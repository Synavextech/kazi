import crypto from 'node:crypto';
import { z } from 'zod';
import { redis, isRedisReady, REDIS_KEYS } from '../config/redis.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { isSupabaseConfigured } from '../config/env.js';
import { optionalAuth, requireRole } from '../middleware/auth.js';
import { publishRealtimeEvent } from '../realtime/uwsServer.js';

const startThreadSchema = z.object({
  visitor_name: z.string().trim().min(2).max(100).optional(),
  visitor_email: z.string().trim().email().optional().or(z.literal('')),
  subject: z.string().trim().max(120).optional(),
  initial_message: z.string().trim().min(1, 'Message cannot be empty').max(2000)
});

const replySchema = z.object({
  body: z.string().trim().min(1, 'Reply cannot be empty').max(2000)
});

const completeSchema = z.object({
  completion_note: z.string().trim().max(500).optional()
});

function parseJson(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function getActiveRedisThreads() {
  if (!isRedisReady()) return [];
  const ids = await redis.smembers(REDIS_KEYS.chatActiveThreads);
  if (!ids.length) return [];

  const threads = [];
  for (const id of ids) {
    const meta = await redis.hgetall(REDIS_KEYS.chatThread(id));
    if (meta && meta.id) {
      const msgCount = await redis.llen(REDIS_KEYS.chatMessages(id));
      threads.push({
        ...meta,
        unread_admin: Number(meta.unread_admin || 0),
        unread_user: Number(meta.unread_user || 0),
        message_count: msgCount,
        source: 'redis'
      });
    } else {
      await redis.srem(REDIS_KEYS.chatActiveThreads, id);
    }
  }

  return threads.sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
}

export async function chatRoutes(fastify) {
  // Start a new active LiveChat thread directly in Redis (bypasses Supabase until Admin completes)
  fastify.post('/api/chat/threads', { preHandler: [optionalAuth] }, async (request, reply) => {
    if (!isRedisReady()) {
      return reply.code(503).send({ error: 'Live support chat is temporarily unavailable. Please try again shortly.' });
    }

    const parsed = startThreadSchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid chat request.' });
    }

    const input = parsed.data;
    const threadId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const visitorName = request.user?.full_name || input.visitor_name || 'Platform Visitor';
    const visitorEmail = request.user?.email || input.visitor_email || '';

    const threadMeta = {
      id: threadId,
      user_id: request.user?.id || '',
      visitor_name: visitorName,
      visitor_email: visitorEmail,
      subject: input.subject || 'Live Support',
      status: 'open',
      created_at: nowIso,
      updated_at: nowIso,
      last_message: input.initial_message.slice(0, 160),
      unread_admin: '1',
      unread_user: '0'
    };

    const firstMsg = {
      id: crypto.randomUUID(),
      thread_id: threadId,
      sender_id: request.user?.id || null,
      sender_role: 'user',
      sender_name: visitorName,
      body: input.initial_message,
      created_at: nowIso
    };

    await redis.hset(REDIS_KEYS.chatThread(threadId), threadMeta);
    await redis.sadd(REDIS_KEYS.chatActiveThreads, threadId);
    await redis.rpush(REDIS_KEYS.chatMessages(threadId), JSON.stringify(firstMsg));

    await publishRealtimeEvent('admin:events', 'chat:thread_updated', {
      thread: threadMeta,
      message: firstMsg
    });

    return reply.code(201).send({
      thread: { ...threadMeta, unread_admin: 1, unread_user: 0, source: 'redis' },
      messages: [firstMsg]
    });
  });

  // Get current user's active Redis threads + settled completed threads from Supabase
  fastify.get('/api/chat/my-threads', { preHandler: [optionalAuth] }, async (request, reply) => {
    const queryThreadId = request.query?.threadId ? String(request.query.threadId).trim() : null;
    const activeAll = await getActiveRedisThreads();

    const activeMine = activeAll.filter((t) => {
      const isAdmin = request.user?.role === 'admin';
      const isOwner = Boolean(request.user?.id && t.user_id && t.user_id === request.user.id);
      const isGuestThread = !t.user_id;
      if (isOwner) return true;
      if (queryThreadId && t.id === queryThreadId && (isGuestThread || isAdmin)) return true;
      return false;
    });

    let completedMine = [];
    if (request.user?.id && isSupabaseConfigured()) {
      try {
        const supabase = getSupabaseAdmin();
        const { data } = await supabase
          .from('chat_threads')
          .select('*')
          .eq('user_id', request.user.id)
          .order('updated_at', { ascending: false })
          .limit(20);
        completedMine = (data || []).map((t) => ({ ...t, source: 'supabase' }));
      } catch {
        completedMine = [];
      }
    }

    return reply.send({ active: activeMine, completed: completedMine });
  });

  // Fetch messages for a thread (from Redis if active, else Supabase if settled/completed)
  fastify.get('/api/chat/threads/:id/messages', { preHandler: [optionalAuth] }, async (request, reply) => {
    const threadId = request.params.id;

    if (isRedisReady()) {
      const exists = await redis.exists(REDIS_KEYS.chatThread(threadId));
      if (exists) {
        const meta = await redis.hgetall(REDIS_KEYS.chatThread(threadId));
        const isAdmin = request.user?.role === 'admin';
        const isOwner = request.user?.id && meta.user_id && meta.user_id === request.user.id;
        const isVisitor = !meta.user_id;

        if (!isAdmin && !isOwner && !isVisitor) {
          return reply.code(403).send({ error: 'Unauthorized chat thread access.' });
        }

        const raw = await redis.lrange(REDIS_KEYS.chatMessages(threadId), 0, -1);
        const messages = raw.map(parseJson).filter(Boolean);
        return reply.send({ thread: { ...meta, source: 'redis' }, messages });
      }
    }

    // Fallback to settled Supabase archive for completed threads
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseAdmin();
      const { data: thread } = await supabase
        .from('chat_threads')
        .select('*')
        .eq('id', threadId)
        .maybeSingle();

      if (thread) {
        const isAdmin = request.user?.role === 'admin';
        const isOwner = request.user?.id && thread.user_id === request.user.id;
        const isVisitor = !thread.user_id;
        if (!isAdmin && !isOwner && !isVisitor) {
          return reply.code(403).send({ error: 'Unauthorized chat thread access.' });
        }

        const { data: messages } = await supabase
          .from('chat_messages')
          .select('*')
          .eq('thread_id', threadId)
          .order('created_at', { ascending: true });

        return reply.send({ thread: { ...thread, source: 'supabase' }, messages: messages || [] });
      }
    }

    return reply.code(404).send({ error: 'Chat thread not found.' });
  });

  // Admin: Unified LiveChat Inbox (all active Redis threads + completed Supabase archive)
  fastify.get('/api/chat/admin/threads', { preHandler: [requireRole('admin')] }, async (_request, reply) => {
    const active = await getActiveRedisThreads();

    let completed = [];
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseAdmin();
      const { data } = await supabase
        .from('chat_threads')
        .select('*')
        .eq('status', 'completed')
        .order('completed_at', { ascending: false })
        .limit(50);
      completed = (data || []).map((t) => ({ ...t, source: 'supabase' }));
    }

    return reply.send({ active, completed });
  });

  // Admin: Reply to an active Redis thread (also works over uWebSockets.js directly)
  fastify.post('/api/chat/admin/threads/:id/reply', { preHandler: [requireRole('admin')] }, async (request, reply) => {
    if (!isRedisReady()) {
      return reply.code(503).send({ error: 'Live support service is temporarily unavailable.' });
    }

    const parsed = replySchema.safeParse(request.body || {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Reply body required.' });
    }

    const threadId = request.params.id;
    const exists = await redis.exists(REDIS_KEYS.chatThread(threadId));
    if (!exists) {
      return reply.code(404).send({ error: 'Active chat thread not found.' });
    }

    const nowIso = new Date().toISOString();
    const meta = await redis.hgetall(REDIS_KEYS.chatThread(threadId));
    const msg = {
      id: crypto.randomUUID(),
      thread_id: threadId,
      sender_id: request.user.id,
      sender_role: 'admin',
      sender_name: request.user.full_name || 'HireMeToday Admin',
      body: parsed.data.body,
      created_at: nowIso
    };

    await redis.rpush(REDIS_KEYS.chatMessages(threadId), JSON.stringify(msg));
    await redis.hset(REDIS_KEYS.chatThread(threadId), {
      status: 'in_progress',
      updated_at: nowIso,
      last_message: parsed.data.body.slice(0, 160),
      unread_admin: '0',
      unread_user: String(Number(meta.unread_user || 0) + 1)
    });

    const updatedMeta = await redis.hgetall(REDIS_KEYS.chatThread(threadId));
    await publishRealtimeEvent(`chat:${threadId}`, 'chat:message', { thread: updatedMeta, message: msg });
    await publishRealtimeEvent('admin:events', 'chat:thread_updated', { thread: updatedMeta, message: msg });

    return reply.code(201).send({ thread: updatedMeta, message: msg });
  });

  // Admin: Complete Thread -> Validates & settles the full Redis conversation into Supabase
  fastify.post('/api/chat/admin/threads/:id/complete', { preHandler: [requireRole('admin')] }, async (request, reply) => {
    if (!isRedisReady()) {
      return reply.code(503).send({ error: 'Live support service is temporarily unavailable.' });
    }

    const parsed = completeSchema.safeParse(request.body || {});
    const completionNote = parsed.success ? (parsed.data.completion_note || 'Conversation resolved and completed by support.') : 'Conversation resolved and completed by support.';

    const threadId = request.params.id;
    const meta = await redis.hgetall(REDIS_KEYS.chatThread(threadId));
    if (!meta || !meta.id) {
      return reply.code(404).send({ error: 'Active conversation not found.' });
    }

    const rawMessages = await redis.lrange(REDIS_KEYS.chatMessages(threadId), 0, -1);
    const messages = rawMessages.map(parseJson).filter(Boolean);
    const nowIso = new Date().toISOString();

    const completionMsg = {
      id: crypto.randomUUID(),
      thread_id: threadId,
      sender_id: request.user.id,
      sender_role: 'system',
      sender_name: 'HireMeToday Support',
      body: completionNote,
      created_at: nowIso
    };
    const allMessages = [...messages, completionMsg];

    // Persist settled conversation into Supabase
    const supabase = getSupabaseAdmin();
    const { data: settledThread, error: threadErr } = await supabase
      .from('chat_threads')
      .upsert(
        {
          id: threadId,
          user_id: meta.user_id || null,
          visitor_name: meta.visitor_name || 'Platform Visitor',
          visitor_email: meta.visitor_email || null,
          subject: meta.subject || 'Live Support',
          status: 'completed',
          assigned_admin_id: request.user.id,
          completion_note: completionNote,
          completed_at: nowIso,
          created_at: meta.created_at || nowIso,
          updated_at: nowIso
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (threadErr) {
      request.log.error(threadErr);
      return reply.code(500).send({ error: 'Unable to archive the completed conversation right now.' });
    }

    if (allMessages.length > 0) {
      const rows = allMessages.map((m) => ({
        id: m.id,
        thread_id: threadId,
        sender_id: m.sender_id || null,
        sender_role: m.sender_role,
        sender_name: m.sender_name,
        body: m.body,
        created_at: m.created_at || nowIso
      }));

      const { error: msgErr } = await supabase
        .from('chat_messages')
        .upsert(rows, { onConflict: 'id' });

      if (msgErr) {
        request.log.error(msgErr);
        return reply.code(500).send({ error: 'Unable to archive conversation messages right now.' });
      }
    }

    // Clear active Redis keys after settled persistence
    await redis.srem(REDIS_KEYS.chatActiveThreads, threadId);
    await redis.del(REDIS_KEYS.chatThread(threadId), REDIS_KEYS.chatMessages(threadId));

    // Broadcast completion to participant and admin dashboard
    await publishRealtimeEvent(`chat:${threadId}`, 'chat:completed', {
      thread: settledThread,
      completionMessage: completionMsg
    });
    await publishRealtimeEvent('admin:events', 'chat:completed', {
      thread: settledThread,
      completionMessage: completionMsg
    });

    return reply.send({ thread: settledThread, messagesCount: allMessages.length });
  });
}
