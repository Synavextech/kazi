import Redis from 'ioredis';
import { env } from './env.js';

const redisOptions = {
  maxRetriesPerRequest: 2,
  enableReadyCheck: true,
  lazyConnect: false,
  retryStrategy(times) {
    if (times > 10) {
      return 5000;
    }
    return Math.min(times * 300, 3000);
  }
};

export const redis = new Redis(env.REDIS_URL, redisOptions);
export const redisPub = new Redis(env.REDIS_URL, redisOptions);
export const redisSub = new Redis(env.REDIS_URL, redisOptions);

let redisConnected = false;
let lastRedisError = null;

function attachLifecycleListeners(client, label) {
  client.on('ready', () => {
    if (label === 'main') {
      redisConnected = true;
      lastRedisError = null;
      console.log(`[Redis] Connected to ${env.REDIS_URL}`);
    }
  });

  client.on('error', (err) => {
    if (label === 'main') {
      redisConnected = false;
      if (lastRedisError !== err.message) {
        lastRedisError = err.message;
        console.warn(`[Redis] Connection issue (${env.REDIS_URL}): ${err.message}. Ensure redis-server is running.`);
      }
    }
  });

  client.on('close', () => {
    if (label === 'main') {
      redisConnected = false;
    }
  });
}

attachLifecycleListeners(redis, 'main');
attachLifecycleListeners(redisPub, 'pub');
attachLifecycleListeners(redisSub, 'sub');

export function isRedisReady() {
  return redisConnected && redis.status === 'ready';
}

export function getRedisStatus() {
  return {
    connected: isRedisReady(),
    status: redis.status,
    url: env.REDIS_URL,
    error: lastRedisError
  };
}

export const REDIS_KEYS = {
  session: (sid) => `hiremetoday:session:${sid}`,
  userSessions: (userId) => `hiremetoday:user_sessions:${userId}`,
  screen: (clientId) => `hiremetoday:screen:${clientId}`,
  presence: 'hiremetoday:presence:online',
  chatActiveThreads: 'hiremetoday:chat:active_threads',
  chatThread: (threadId) => `hiremetoday:chat:thread:${threadId}`,
  chatMessages: (threadId) => `hiremetoday:chat:messages:${threadId}`,
  broadcastChannel: 'hiremetoday:realtime:broadcast',
  applicationDraft: (userId, jobId) => `hiremetoday:app_draft:${userId}:${jobId}`,
  applicationDraftIndex: (userId) => `hiremetoday:app_drafts:user:${userId}`,
  applicationDraftUsers: 'hiremetoday:app_drafts:users',
  notificationCooldown: (type, userId, refId = 'default') => `hiremetoday:notif_cooldown:${type}:${userId}:${refId}`,
  cookieConsent: (clientId) => `hiremetoday:cookie_consent:${clientId}`,
  jobClicks: (jobId) => `hiremetoday:job_clicks:${jobId}`,
  passwordResetToken: (token) => `hiremetoday:pwd_reset:${token}`,
  rateLimit: (bucket, id) => `hiremetoday:rl:${bucket}:${id}`
};

export async function closeRedisConnections() {
  await Promise.allSettled([
    redis.quit(),
    redisPub.quit(),
    redisSub.quit()
  ]);
}
