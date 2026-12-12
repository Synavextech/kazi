import uWSModule from 'uWebSockets.js';
import crypto from 'node:crypto';
import net from 'node:net';
import { env } from '../config/env.js';
import { redis, redisPub, redisSub, isRedisReady, REDIS_KEYS } from '../config/redis.js';
import { getSessionFromCookieHeader } from '../middleware/auth.js';
import { saveApplicationDraft } from '../services/notificationService.js';

const uWS = uWSModule.default || uWSModule;

let uwsApp = null;
let listenSocket = null;
let uwsReady = false;

const textDecoder = new TextDecoder();

function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

function safeSend(ws, data) {
  try {
    const ud = ws.getUserData();
    if (!ud || ud.closed) return false;
    ws.send(typeof data === 'string' ? data : JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

function safeSubscribe(ws, topic) {
  try {
    const ud = ws.getUserData();
    if (!ud || ud.closed) return false;
    ws.subscribe(topic);
    return true;
  } catch {
    return false;
  }
}

export function isUwsReady() {
  return uwsReady;
}

export async function publishRealtimeEvent(topic, event, payload) {
  const envelope = JSON.stringify({
    topic,
    event,
    payload,
    ts: Date.now()
  });

  if (isRedisReady()) {
    await redisPub.publish(REDIS_KEYS.broadcastChannel, envelope);
  } else if (uwsApp) {
    uwsApp.publish(topic, envelope);
  }
}

async function handleChatMessage(ws, userData, data) {
  if (!isRedisReady()) {
    safeSend(ws, { event: 'error', payload: { message: 'Live support chat is temporarily unavailable.' } });
    return;
  }

  const body = String(data.body || '').trim();
  if (!body) return;

  let threadId = data.threadId ? String(data.threadId).trim() : '';
  const nowIso = new Date().toISOString();

  if (!threadId) {
    threadId = crypto.randomUUID();
    const visitorName = userData.full_name || String(data.visitorName || 'Platform Visitor').trim().slice(0, 80);
    const visitorEmail = userData.email || String(data.visitorEmail || '').trim().slice(0, 120);
    const subject = String(data.subject || 'Platform Support').trim().slice(0, 120);

    await redis.hset(REDIS_KEYS.chatThread(threadId), {
      id: threadId,
      user_id: userData.userId || '',
      visitor_name: visitorName,
      visitor_email: visitorEmail,
      subject,
      status: 'open',
      created_at: nowIso,
      updated_at: nowIso,
      last_message: body.slice(0, 160),
      unread_admin: '1',
      unread_user: '0'
    });
    await redis.sadd(REDIS_KEYS.chatActiveThreads, threadId);
    safeSubscribe(ws, `chat:${threadId}`);
  } else {
    const exists = await redis.exists(REDIS_KEYS.chatThread(threadId));
    if (!exists) {
      safeSend(ws, { event: 'chat:error', payload: { threadId, message: 'Chat thread not found or already completed.' } });
      return;
    }

    const threadMeta = await redis.hgetall(REDIS_KEYS.chatThread(threadId));
    const isAdmin = userData.role === 'admin';
    const isOwner = userData.userId && threadMeta.user_id && threadMeta.user_id === userData.userId;
    const isVisitorThread = !threadMeta.user_id;

    if (!isAdmin && !isOwner && !isVisitorThread) {
      safeSend(ws, { event: 'chat:error', payload: { threadId, message: 'Unauthorized chat thread access.' } });
      return;
    }

    const updates = {
      updated_at: nowIso,
      last_message: body.slice(0, 160),
      status: isAdmin ? 'in_progress' : threadMeta.status || 'open'
    };

    if (isAdmin) {
      updates.unread_admin = '0';
      updates.unread_user = String(Number(threadMeta.unread_user || 0) + 1);
    } else {
      updates.unread_admin = String(Number(threadMeta.unread_admin || 0) + 1);
      updates.unread_user = '0';
    }

    await redis.hset(REDIS_KEYS.chatThread(threadId), updates);
    safeSubscribe(ws, `chat:${threadId}`);
  }

  const isAdmin = userData.role === 'admin';
  const msg = {
    id: crypto.randomUUID(),
    thread_id: threadId,
    sender_id: userData.userId || null,
    sender_role: isAdmin ? 'admin' : 'user',
    sender_name: isAdmin
      ? (userData.full_name || 'HireMeToday Admin')
      : (userData.full_name || String(data.visitorName || 'Visitor').trim()),
    body,
    created_at: nowIso
  };

  await redis.rpush(REDIS_KEYS.chatMessages(threadId), JSON.stringify(msg));
  const threadMeta = await redis.hgetall(REDIS_KEYS.chatThread(threadId));

  // Notify thread participants and admin live inbox via Redis pub/sub -> uWS
  await publishRealtimeEvent(`chat:${threadId}`, 'chat:message', { thread: threadMeta, message: msg });
  await publishRealtimeEvent('admin:events', 'chat:thread_updated', { thread: threadMeta, message: msg });
}

async function handleChatJoin(ws, userData, data) {
  const threadId = String(data.threadId || '').trim();
  if (!threadId || !isRedisReady()) return;

  const threadMeta = await redis.hgetall(REDIS_KEYS.chatThread(threadId));
  if (!threadMeta || !threadMeta.id) {
    safeSend(ws, { event: 'chat:joined', payload: { threadId, thread: null, messages: [] } });
    return;
  }

  const isAdmin = userData.role === 'admin';
  const isOwner = userData.userId && threadMeta.user_id && threadMeta.user_id === userData.userId;
  const isVisitorThread = !threadMeta.user_id;

  if (!isAdmin && !isOwner && !isVisitorThread) {
    return;
  }

  safeSubscribe(ws, `chat:${threadId}`);

  if (isAdmin) {
    await redis.hset(REDIS_KEYS.chatThread(threadId), 'unread_admin', '0');
  } else {
    await redis.hset(REDIS_KEYS.chatThread(threadId), 'unread_user', '0');
  }

  const rawMessages = await redis.lrange(REDIS_KEYS.chatMessages(threadId), 0, -1);
  const messages = rawMessages.map((item) => safeJsonParse(item)).filter(Boolean);

  safeSend(ws, {
    event: 'chat:joined',
    payload: { threadId, thread: threadMeta, messages }
  });
}

export async function startUwsServer() {
  return new Promise((resolve, reject) => {
    uwsApp = uWS.App();

    uwsApp.ws('/ws', {
      compression: uWS.SHARED_COMPRESSOR,
      maxPayloadLength: 1024 * 256,
      idleTimeout: 90,

      upgrade: async (res, req, context) => {
        const upgradeAborted = { aborted: false };
        res.onAborted(() => {
          upgradeAborted.aborted = true;
        });

        const secWebSocketKey = req.getHeader('sec-websocket-key');
        const secWebSocketProtocol = req.getHeader('sec-websocket-protocol');
        const secWebSocketExtensions = req.getHeader('sec-websocket-extensions');
        const cookieHeader = req.getHeader('cookie') || '';
        const query = req.getQuery() || '';
        const params = new URLSearchParams(query);
        const clientId = params.get('clientId') || crypto.randomUUID();

        let session = null;
        try {
          session = await getSessionFromCookieHeader(cookieHeader);
        } catch {
          session = null;
        }

        if (upgradeAborted.aborted) return;

        res.cork(() => {
          res.upgrade(
            {
              clientId,
              userId: session?.userId || null,
              role: session?.role || 'guest',
              full_name: session?.full_name || null,
              email: session?.email || null,
              connectedAt: new Date().toISOString(),
              closed: false
            },
            secWebSocketKey,
            secWebSocketProtocol,
            secWebSocketExtensions,
            context
          );
        });
      },

      open: async (ws) => {
        const userData = ws.getUserData();
        safeSubscribe(ws, 'jobs:updates');
        safeSubscribe(ws, 'hiring:recent');

        if (userData.userId) {
          safeSubscribe(ws, `user:${userData.userId}`);
        }
        if (userData.role === 'admin') {
          safeSubscribe(ws, 'admin:events');
        }

        if (isRedisReady()) {
          await redis.hset(
            REDIS_KEYS.presence,
            userData.clientId,
            JSON.stringify({
              userId: userData.userId,
              role: userData.role,
              connectedAt: userData.connectedAt
            })
          );
        }

        safeSend(ws, {
          event: 'connection:ready',
          payload: {
            clientId: userData.clientId,
            authenticated: Boolean(userData.userId),
            role: userData.role,
            redisReady: isRedisReady()
          }
        });
      },

      message: async (ws, message) => {
        const rawText = textDecoder.decode(message);
        const parsed = safeJsonParse(rawText);
        if (!parsed || !parsed.event) return;

        const userData = ws.getUserData();
        const payload = parsed.payload || {};

        switch (parsed.event) {
          case 'ping': {
            safeSend(ws, { event: 'pong', payload: { ts: Date.now() } });
            break;
          }

          case 'screen:sync': {
            // Track and save client screen state directly in Redis memory layer (bypasses Supabase)
            if (!isRedisReady()) break;
            const key = REDIS_KEYS.screen(userData.userId || userData.clientId);
            const screenSnapshot = {
              clientId: userData.clientId,
              userId: userData.userId,
              route: String(payload.route || '/').slice(0, 200),
              viewport: payload.viewport || null,
              activePane: payload.activePane || null,
              filters: payload.filters || {},
              drafts: payload.drafts || {},
              scrollY: Number(payload.scrollY || 0),
              updatedAt: new Date().toISOString()
            };
            await redis.set(key, JSON.stringify(screenSnapshot), 'EX', 60 * 60 * 24);
            safeSend(ws, { event: 'screen:synced', payload: { updatedAt: screenSnapshot.updatedAt } });
            break;
          }

          case 'screen:restore': {
            if (!isRedisReady()) break;
            const key = REDIS_KEYS.screen(userData.userId || userData.clientId);
            const saved = await redis.get(key);
            safeSend(ws, {
              event: 'screen:restored',
              payload: saved ? safeJsonParse(saved) : null
            });
            break;
          }

          case 'application:draft_save': {
            if (!userData.userId || userData.role !== 'applicant' || !payload.job_id || !isRedisReady()) break;
            const savedDraft = await saveApplicationDraft(userData.userId, String(payload.job_id), payload);
            if (savedDraft) {
              safeSend(ws, {
                event: 'application:draft_saved',
                payload: { job_id: savedDraft.job_id, updated_at: savedDraft.updated_at }
              });
            }
            break;
          }

          case 'chat:join': {
            await handleChatJoin(ws, userData, payload);
            break;
          }

          case 'chat:message': {
            await handleChatMessage(ws, userData, payload);
            break;
          }

          case 'chat:typing': {
            const threadId = String(payload.threadId || '').trim();
            if (!threadId || !isRedisReady()) break;
            const threadMeta = await redis.hgetall(REDIS_KEYS.chatThread(threadId));
            if (!threadMeta || !threadMeta.id) break;
            const isAdmin = userData.role === 'admin';
            const isOwner = Boolean(userData.userId && threadMeta.user_id && threadMeta.user_id === userData.userId);
            const isVisitorThread = !threadMeta.user_id;
            if (!isAdmin && !isOwner && !isVisitorThread) break;

            await publishRealtimeEvent(`chat:${threadId}`, 'chat:typing', {
              threadId,
              senderRole: isAdmin ? 'admin' : 'user',
              senderName: userData.full_name || payload.senderName || 'User',
              isTyping: Boolean(payload.isTyping)
            });
            break;
          }

          default:
            break;
        }
      },

      close: async (ws) => {
        const userData = ws.getUserData();
        if (userData) {
          userData.closed = true;
        }
        if (isRedisReady() && userData?.clientId) {
          await redis.hdel(REDIS_KEYS.presence, userData.clientId);
        }
      }
    });

    // Subscribe (and auto-resubscribe after reconnects) to fan out Redis pub/sub to native uWS topics
    const subscribeBroadcast = () => {
      redisSub.subscribe(REDIS_KEYS.broadcastChannel).catch((err) => {
        console.warn('[uWS] Deferred Redis pub/sub subscription:', err.message);
      });
    };
    subscribeBroadcast();
    redisSub.on('ready', subscribeBroadcast);

    redisSub.on('message', (channel, message) => {
      if (channel !== REDIS_KEYS.broadcastChannel || !uwsApp) return;
      const parsed = safeJsonParse(message);
      if (!parsed || !parsed.topic) return;
      uwsApp.publish(parsed.topic, message);
    });

    uwsApp.listen('127.0.0.1', env.WS_INTERNAL_PORT, (token) => {
      if (token) {
        listenSocket = token;
        uwsReady = true;
        console.log(`[uWebSockets.js] Native WebSocket engine listening internally on 127.0.0.1:${env.WS_INTERNAL_PORT}`);
        resolve();
      } else {
        reject(new Error(`Failed to start uWebSockets.js on 127.0.0.1:${env.WS_INTERNAL_PORT}`));
      }
    });
  });
}

export function attachUpgradeBridge(httpServer) {
  httpServer.on('upgrade', (req, clientSocket, head) => {
    if (!req.url || !req.url.startsWith('/ws')) {
      clientSocket.destroy();
      return;
    }

    const upstream = net.connect(env.WS_INTERNAL_PORT, '127.0.0.1', () => {
      let rawRequest = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        rawRequest += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
      }
      rawRequest += '\r\n';
      upstream.write(rawRequest);
      if (head && head.length > 0) {
        upstream.write(head);
      }

      clientSocket.pipe(upstream);
      upstream.pipe(clientSocket);
    });

    const cleanup = () => {
      if (!clientSocket.destroyed) clientSocket.destroy();
      if (!upstream.destroyed) upstream.destroy();
    };

    upstream.on('error', cleanup);
    clientSocket.on('error', cleanup);
    upstream.on('close', cleanup);
    clientSocket.on('close', cleanup);
  });
}

export function stopUwsServer() {
  if (listenSocket) {
    uWS.us_listen_socket_close(listenSocket);
    listenSocket = null;
    uwsReady = false;
  }
}
