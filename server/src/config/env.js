import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Locate root .env cleanly from either server/src/config or bundled dist/server
const candidateEnvPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../../.env'),
  path.resolve(__dirname, '../../.env')
];

const envPath = candidateEnvPaths.find((p) => fs.existsSync(p));
if (envPath) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

const normalizedClientUrl = String(process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/+$/, '');
const nodeEnv = process.env.NODE_ENV || 'development';
const cookieSecure =
  process.env.COOKIE_SECURE === 'true'
    ? true
    : process.env.COOKIE_SECURE === 'false'
      ? false
      : (nodeEnv === 'production' && normalizedClientUrl.startsWith('https://'));

export const env = {
  PORT: Number(process.env.PORT || 5000),
  WS_INTERNAL_PORT: Number(process.env.WS_INTERNAL_PORT || 5001),
  HOST: process.env.HOST || '0.0.0.0',
  NODE_ENV: nodeEnv,
  CLIENT_URL: normalizedClientUrl,
  COOKIE_SECURE: cookieSecure,

  REDIS_URL: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  COOKIE_SECRET: process.env.COOKIE_SECRET || 'hiremetoday_session_secret_replace_in_production_2026',

  SUPABASE_URL: process.env.SUPABASE_URL || '',
  SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || '',
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',

  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: Number(process.env.SMTP_PORT || 465),
  SMTP_SECURE:
    process.env.SMTP_SECURE === 'true' ||
    (process.env.SMTP_SECURE !== 'false' && Number(process.env.SMTP_PORT || 465) === 465),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || 'HireMeToday Talent Team <recruitment@hiremetoday.com>',

  REMINDER_INTERVAL_MINUTES: Math.max(5, Number(process.env.REMINDER_INTERVAL_MINUTES || 30)),
  PENDING_APP_REMINDER_DELAY_MINUTES: Math.max(1, Number(process.env.PENDING_APP_REMINDER_DELAY_MINUTES || 15)),
  NOTIFICATION_COOLDOWN_HOURS: Math.max(1, Number(process.env.NOTIFICATION_COOLDOWN_HOURS || 24)),

  ADMIN_EMAIL: process.env.ADMIN_EMAIL || '',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
  ADMIN_FULL_NAME: process.env.ADMIN_FULL_NAME || 'System Administrator',
  ADMIN_PHONE: process.env.ADMIN_PHONE || ''
};

export function isSupabaseConfigured() {
  return Boolean(
    env.SUPABASE_URL &&
    !env.SUPABASE_URL.includes('your-supabase-project') &&
    env.SUPABASE_ANON_KEY &&
    !env.SUPABASE_ANON_KEY.includes('your-supabase-anon-key') &&
    env.SUPABASE_SERVICE_ROLE_KEY &&
    !env.SUPABASE_SERVICE_ROLE_KEY.includes('your-supabase-service-role-key')
  );
}

export function isSmtpConfigured() {
  return Boolean(
    env.SMTP_HOST &&
    env.SMTP_USER &&
    env.SMTP_PASS &&
    !env.SMTP_PASS.includes('your-smtp-app-password')
  );
}

export function resolveRootDistClientPath() {
  const candidates = [
    path.resolve(__dirname, '../client'),
    path.resolve(process.cwd(), 'dist/client'),
    path.resolve(__dirname, '../../../dist/client')
  ];
  return (
    candidates.find((p) => fs.existsSync(path.join(p, 'index.html'))) ||
    candidates.find((p) => fs.existsSync(p)) ||
    candidates[1]
  );
}
