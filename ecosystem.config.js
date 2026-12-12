/**
 * PM2 Process Manager Configuration for HireMeToday VPS Deployment
 *
 * IMPORTANT:
 * - Always run in `fork` mode with `instances: 1` because Fastify bridges `/ws`
 *   upgrades to the internal native `uWebSockets.js` engine on `WS_INTERNAL_PORT` (5001).
 *   Running in `cluster` mode would cause port collisions on port 5001.
 *
 * Deploy commands:
 *   npm install && npm run build
 *   pm2 start ecosystem.config.js --env production
 *   pm2 save && pm2 startup
 */
module.exports = {
  apps: [
    {
      name: 'hiremetoday',
      script: './dist/server/index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      kill_timeout: 5000,
      listen_timeout: 8000,
      env: {
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: 5000,
        WS_INTERNAL_PORT: 5001
      },
      env_development: {
        NODE_ENV: 'development',
        HOST: '0.0.0.0',
        PORT: 5000,
        WS_INTERNAL_PORT: 5001
      },
      env_production: {
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: 5000,
        WS_INTERNAL_PORT: 5001
      },
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true
    }
  ]
};
