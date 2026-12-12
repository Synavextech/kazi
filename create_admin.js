#!/usr/bin/env node
/**
 * HireMeToday Admin Account Provisioning Script (Root Entrypoint)
 *
 * Usage (reads ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_FULL_NAME, ADMIN_PHONE from .env):
 *   node create_admin.js
 *   npm run seed:admin
 *
 * Usage with CLI overrides:
 *   node create_admin.js --email admin@hiremetoday.com --password "StrongPassword123!" --name "System Admin" --phone "+14155550199" --country "United States"
 */
'use strict';

import('./server/src/scripts/create_admin.js')
  .then(({ createAdmin }) => createAdmin(process.argv.slice(2)))
  .catch((err) => {
    console.error('[HireMeToday] Admin creation failed:', err);
    process.exit(1);
  });
