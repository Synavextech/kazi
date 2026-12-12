import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { redis, isRedisReady, REDIS_KEYS } from '../config/redis.js';
import { getSupabaseAdmin } from '../config/supabase.js';

export const SESSION_COOKIE_NAME = 'hiremetoday_sid';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function signSessionId(sid) {
  const sig = crypto
    .createHmac('sha256', env.COOKIE_SECRET)
    .update(sid)
    .digest('base64url');
  return `${sid}.${sig}`;
}

export function verifySignedSessionCookie(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return null;
  const dotIdx = rawValue.lastIndexOf('.');
  if (dotIdx <= 0) return null;

  const sid = rawValue.slice(0, dotIdx);
  const providedSig = rawValue.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', env.COOKIE_SECRET)
    .update(sid)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  return sid;
}

export function parseCookiesHeader(cookieHeader = '') {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

export async function createSession({ user, profile, accessToken, refreshToken }) {
  if (!isRedisReady()) {
    const err = new Error('Session service is temporarily unavailable. Please try again shortly.');
    err.statusCode = 503;
    throw err;
  }

  const sid = crypto.randomBytes(32).toString('hex');
  const payload = {
    sessionId: sid,
    userId: user.id,
    email: user.email,
    role: profile?.role || 'applicant',
    full_name: profile?.full_name || user.user_metadata?.full_name || user.email.split('@')[0],
    kyc_status: profile?.kyc_status || 'unverified',
    accessToken: accessToken || null,
    refreshToken: refreshToken || null,
    createdAt: new Date().toISOString()
  };

  await redis.set(REDIS_KEYS.session(sid), JSON.stringify(payload), 'EX', SESSION_TTL_SECONDS);
  await redis.sadd(REDIS_KEYS.userSessions(user.id), sid);
  await redis.expire(REDIS_KEYS.userSessions(user.id), SESSION_TTL_SECONDS);
  return { sid, session: payload };
}

export async function syncUserSessions(userId, patch) {
  if (!userId || !isRedisReady()) return 0;
  const sids = await redis.smembers(REDIS_KEYS.userSessions(userId));
  if (!sids.length) return 0;

  let updatedCount = 0;
  for (const sid of sids) {
    const raw = await redis.get(REDIS_KEYS.session(sid));
    if (!raw) {
      await redis.srem(REDIS_KEYS.userSessions(userId), sid);
      continue;
    }
    try {
      const current = JSON.parse(raw);
      const updated = { ...current, ...patch };
      await redis.set(REDIS_KEYS.session(sid), JSON.stringify(updated), 'EX', SESSION_TTL_SECONDS);
      updatedCount += 1;
    } catch {
      await redis.srem(REDIS_KEYS.userSessions(userId), sid);
    }
  }
  return updatedCount;
}

export async function revokeAllUserSessions(userId) {
  if (!userId || !isRedisReady()) return 0;
  const sids = await redis.smembers(REDIS_KEYS.userSessions(userId));
  if (!sids.length) return 0;
  const sessionKeys = sids.map((sid) => REDIS_KEYS.session(sid));
  await redis.del(...sessionKeys, REDIS_KEYS.userSessions(userId));
  return sids.length;
}

export async function updateSessionData(sid, patch) {
  if (!sid || !isRedisReady()) return null;
  const raw = await redis.get(REDIS_KEYS.session(sid));
  if (!raw) return null;
  const current = JSON.parse(raw);
  const updated = { ...current, ...patch };
  await redis.set(REDIS_KEYS.session(sid), JSON.stringify(updated), 'EX', SESSION_TTL_SECONDS);
  return updated;
}

export async function getSessionBySid(sid) {
  if (!sid || !isRedisReady()) return null;
  const raw = await redis.get(REDIS_KEYS.session(sid));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function getSessionFromCookieHeader(cookieHeader) {
  const cookies = parseCookiesHeader(cookieHeader);
  const sid = verifySignedSessionCookie(cookies[SESSION_COOKIE_NAME]);
  if (!sid) return null;
  return getSessionBySid(sid);
}

export function setSessionCookie(reply, sid) {
  reply.setCookie(SESSION_COOKIE_NAME, signSessionId(sid), {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS
  });
}

export function clearSessionCookie(reply) {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/'
  });
}

export async function destroySession(request, reply) {
  const rawCookie = request.cookies?.[SESSION_COOKIE_NAME];
  const sid = verifySignedSessionCookie(rawCookie);
  if (sid && isRedisReady()) {
    const session = await getSessionBySid(sid);
    if (session?.userId) {
      await redis.srem(REDIS_KEYS.userSessions(session.userId), sid);
    }
    await redis.del(REDIS_KEYS.session(sid));
  }
  clearSessionCookie(reply);
}

export async function optionalAuth(request) {
  const rawCookie = request.cookies?.[SESSION_COOKIE_NAME];
  const sid = verifySignedSessionCookie(rawCookie);
  if (!sid) {
    request.user = null;
    return;
  }

  const session = await getSessionBySid(sid);
  if (!session) {
    request.user = null;
    return;
  }

  request.user = {
    id: session.userId,
    email: session.email,
    role: session.role,
    full_name: session.full_name,
    kyc_status: session.kyc_status,
    sessionId: session.sessionId
  };
}

export async function requireAuth(request, reply) {
  await optionalAuth(request);
  if (!request.user) {
    return reply.code(401).send({ error: 'Authentication required. Please sign in.' });
  }
}

export function requireRole(...allowedRoles) {
  return async function roleGuard(request, reply) {
    await optionalAuth(request);
    if (!request.user) {
      return reply.code(401).send({ error: 'Authentication required. Please sign in.' });
    }

    // Re-verify admin role directly against settled Supabase profile for privileged operations
    if (allowedRoles.includes('admin') && request.user.role === 'admin') {
      try {
        const supabase = getSupabaseAdmin();
        const { data } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', request.user.id)
          .single();
        if (!data || data.role !== 'admin') {
          return reply.code(403).send({ error: 'Admin privileges revoked or not found.' });
        }
      } catch (err) {
        return reply.code(err.statusCode || 503).send({ error: err.message });
      }
    }

    if (!allowedRoles.includes(request.user.role)) {
      return reply.code(403).send({ error: 'Insufficient permissions to access this resource.' });
    }
  };
}

export function rateLimit({
  bucket,
  max = 20,
  windowSeconds = 900,
  message = 'Too many requests. Please wait a few minutes and try again.'
}) {
  return async function rateLimitGuard(request, reply) {
    if (!isRedisReady()) return;
    const ip = String(request.ip || request.headers['x-forwarded-for'] || 'unknown')
      .split(',')[0]
      .trim()
      .slice(0, 64);
    const key = REDIS_KEYS.rateLimit(bucket, ip);
    try {
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, windowSeconds);
      }
      if (count > max) {
        const ttl = await redis.ttl(key);
        reply.header('Retry-After', String(ttl > 0 ? ttl : windowSeconds));
        return reply.code(429).send({ error: message });
      }
    } catch {
      // Fail open if Redis momentarily hiccups
    }
  };
}
