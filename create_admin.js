
import { pathToFileURL } from 'node:url';
import { env, isSupabaseConfigured } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';

function parseCliArgs(argv = []) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx !== -1) {
      const key = token.slice(2, eqIdx).trim();
      const val = token.slice(eqIdx + 1).trim();
      args[key] = val;
    } else {
      const key = token.slice(2).trim();
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next.trim();
        i += 1;
      } else {
        args[key] = 'true';
      }
    }
  }
  return args;
}

async function findExistingAuthUserByEmail(supabase, normalizedEmail) {
  let page = 1;
  const perPage = 1000;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed to list Supabase auth users: ${error.message}`);
    }
    const users = data?.users || [];
    const match = users.find((u) => u.email?.toLowerCase() === normalizedEmail);
    if (match) return match;
    if (users.length < perPage) return null;
    page += 1;
  }
}

export async function createAdmin(argv = process.argv.slice(2)) {
  if (!isSupabaseConfigured()) {
    console.error(
      '[HireMeToday] Supabase credentials are not configured in .env yet. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY first.'
    );
    process.exit(1);
  }

  const cli = parseCliArgs(argv);
  const adminEmail = (cli.email || env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = cli.password || env.ADMIN_PASSWORD || '';
  const adminFullName = (cli.name || env.ADMIN_FULL_NAME || 'HireMeToday Administrator').trim();
  const adminPhone = (cli.phone || env.ADMIN_PHONE || '').trim();
  const adminCountry = (cli.country || process.env.ADMIN_COUNTRY || 'United States').trim();

  if (!adminEmail || !adminPassword) {
    console.error(
      '[HireMeToday] Admin email and password are required.\n' +
      'Set ADMIN_EMAIL and ADMIN_PASSWORD in .env, OR pass CLI flags:\n' +
      '  node create_admin.js --email admin@hiremetoday.com --password "StrongPassword123!" --name "Admin Name" --phone "+14155550199" --country "United States"'
    );
    process.exit(1);
  }

  if (adminPassword.length < 8) {
    console.error('[HireMeToday] Admin password must be at least 8 characters long.');
    process.exit(1);
  }

  const supabase = getSupabaseAdmin();

  console.log(`[HireMeToday] Checking existing account for ${adminEmail}...`);
  let adminUser = await findExistingAuthUserByEmail(supabase, adminEmail);

  if (!adminUser) {
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email: adminEmail,
      password: adminPassword,
      email_confirm: true,
      user_metadata: {
        full_name: adminFullName,
        phone_number: adminPhone,
        country: adminCountry,
        role: 'admin'
      }
    });

    if (createErr || !created?.user) {
      console.error('[HireMeToday] Failed to create admin auth account:', createErr?.message);
      process.exit(1);
    }

    adminUser = created.user;
    console.log(`[HireMeToday] Created Supabase auth account: ${adminUser.id}`);
  } else {
    const { error: updateErr } = await supabase.auth.admin.updateUserById(adminUser.id, {
      password: adminPassword,
      email_confirm: true,
      user_metadata: {
        full_name: adminFullName,
        phone_number: adminPhone,
        country: adminCountry,
        role: 'admin'
      }
    });
    if (updateErr) {
      console.error('[HireMeToday] Failed to update existing admin auth account:', updateErr.message);
      process.exit(1);
    }
    console.log(`[HireMeToday] Updated existing Supabase auth account: ${adminUser.id}`);
  }

  const nowIso = new Date().toISOString();
  const { error: profileErr } = await supabase
    .from('profiles')
    .upsert(
      {
        id: adminUser.id,
        email: adminEmail,
        full_name: adminFullName,
        phone_number: adminPhone || null,
        country: adminCountry,
        role: 'admin',
        kyc_status: 'verified',
        kyc_verified_at: nowIso,
        updated_at: nowIso
      },
      { onConflict: 'id' }
    );

  if (profileErr) {
    console.error('[HireMeToday] Failed to upsert admin profile:', profileErr.message);
    if (profileErr.message.toLowerCase().includes('permission denied')) {
      console.error(
        '[HireMeToday] Hint: Run database_schema_config.sql in Supabase SQL Editor to apply PostgreSQL GRANT permissions for service_role.'
      );
    }
    process.exit(1);
  }

  console.log(
    `[HireMeToday] Admin account ready!\n` +
    `  Email:   ${adminEmail}\n` +
    `  Name:    ${adminFullName}\n` +
    `  Country: ${adminCountry}\n` +
    `  Role:    admin (kyc_status: verified)\n` +
    `  Login:   ${env.CLIENT_URL}/auth?mode=login`
  );
  process.exit(0);
}

// Run directly when executed via `node server/src/scripts/create_admin.js`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createAdmin().catch((err) => {
    console.error('[HireMeToday] Admin creation failed:', err);
    process.exit(1);
  });
}
