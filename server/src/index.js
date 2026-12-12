import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import {
  env,
  isSupabaseConfigured,
  isSmtpConfigured,
  resolveRootDistClientPath
} from './config/env.js';
import { getRedisStatus, closeRedisConnections } from './config/redis.js';
import {
  startUwsServer,
  attachUpgradeBridge,
  stopUwsServer,
  isUwsReady
} from './realtime/uwsServer.js';
import { authRoutes } from './routes/auth.js';
import { profileRoutes } from './routes/profile.js';
import { jobsRoutes } from './routes/jobs.js';
import { applicationsRoutes } from './routes/applications.js';
import { interviewsRoutes } from './routes/interviews.js';
import { hiringRoutes } from './routes/hiring.js';
import { travelRoutes } from './routes/travel.js';
import { chatRoutes } from './routes/chat.js';
import { contentRoutes } from './routes/content.js';
import { notificationsRoutes } from './routes/notifications.js';
import { adminRoutes } from './routes/admin.js';
import {
  startNotificationScheduler,
  stopNotificationScheduler
} from './services/notificationService.js';

const app = Fastify({
  trustProxy: true,
  logger: {
    level: env.NODE_ENV === 'production' ? 'info' : 'info'
  }
});

// Core Plugins
await app.register(cors, {
  origin: (origin, cb) => {
    const allowed = [
      env.CLIENT_URL,
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      `http://localhost:${env.PORT}`,
      `http://127.0.0.1:${env.PORT}`
    ];
    if (!origin || allowed.includes(origin)) {
      cb(null, true);
    } else {
      cb(null, false);
    }
  },
  credentials: true
});

await app.register(cookie, {
  secret: env.COOKIE_SECRET
});

await app.register(multipart, {
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB per file
    files: 8
  }
});

// Production Security Headers
app.addHook('onSend', async (_request, reply, payload) => {
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('X-Frame-Options', 'SAMEORIGIN');
  reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (env.NODE_ENV === 'production') {
    reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return payload;
});

// Global error handler for clean production JSON errors
app.setErrorHandler((error, request, reply) => {
  const statusCode = error.statusCode || 500;
  if (statusCode >= 500) {
    request.log.error(error);
  }
  const safeMessage =
    statusCode >= 500 && env.NODE_ENV === 'production'
      ? 'An unexpected server error occurred. Please try again shortly.'
      : (error.message || 'Internal server error');
  reply.code(statusCode).send({
    error: safeMessage
  });
});

// Health & System Readiness Endpoint
app.get('/api/health', async () => {
  const redisStatus = getRedisStatus();
  if (env.NODE_ENV === 'production') {
    return {
      status: 'ok',
      service: 'hiremetoday-backend',
      realtimeReady: isUwsReady(),
      cacheReady: redisStatus.connected,
      timestamp: new Date().toISOString()
    };
  }
  return {
    status: 'ok',
    service: 'hiremetoday-backend',
    port: env.PORT,
    realtime: {
      engine: 'uWebSockets.js',
      ready: isUwsReady(),
      endpoint: '/ws'
    },
    redis: redisStatus,
    supabaseConfigured: isSupabaseConfigured(),
    smtpConfigured: isSmtpConfigured(),
    timestamp: new Date().toISOString()
  };
});

// Register All API Routes
await app.register(authRoutes);
await app.register(profileRoutes);
await app.register(jobsRoutes);
await app.register(applicationsRoutes);
await app.register(interviewsRoutes);
await app.register(hiringRoutes);
await app.register(travelRoutes);
await app.register(chatRoutes);
await app.register(contentRoutes);
await app.register(notificationsRoutes);
await app.register(adminRoutes);

// Serve unified root dist/client whenever built (API routes & /ws take precedence)
const distClientPath = resolveRootDistClientPath();
const hasClientBundle = fs.existsSync(path.join(distClientPath, 'index.html'));
if (hasClientBundle) {
  await app.register(fastifyStatic, {
    root: distClientPath,
    prefix: '/'
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api') || request.url.startsWith('/ws')) {
      return reply.code(404).send({ error: 'Endpoint not found' });
    }
    return reply.sendFile('index.html');
  });
} else {
  console.warn(
    `[HireMeToday] Frontend bundle not found at ${distClientPath}. Run "npm run build" at the project root to generate dist/client.`
  );
}

async function bootstrap() {
  if (
    env.NODE_ENV === 'production' &&
    env.COOKIE_SECRET.includes('replace_in_production')
  ) {
    console.warn('[HireMeToday] WARNING: COOKIE_SECRET is using the fallback value. Set a strong COOKIE_SECRET in .env before public deployment.');
  }
  if (env.NODE_ENV === 'production' && !env.COOKIE_SECURE) {
    console.warn('[HireMeToday] WARNING: Running in production with COOKIE_SECURE=false (non-HTTPS CLIENT_URL). Enable HTTPS and set CLIENT_URL=https://... for secure cookies.');
  }

  await startUwsServer();
  attachUpgradeBridge(app.server);
  startNotificationScheduler();

  await app.listen({ port: env.PORT, host: env.HOST });
  console.log(`[HireMeToday] Backend HTTP + WebSocket (/ws) running on http://${env.HOST}:${env.PORT}`);
  if (hasClientBundle) {
    console.log(`[HireMeToday] Serving frontend static bundle from ${distClientPath}`);
  }
}

async function shutdown(signal) {
  console.log(`[HireMeToday] Shutting down gracefully (${signal})...`);
  stopNotificationScheduler();
  stopUwsServer();
  await app.close();
  await closeRedisConnections();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

bootstrap().catch((err) => {
  console.error('[HireMeToday] Fatal startup error:', err);
  process.exit(1);
});
