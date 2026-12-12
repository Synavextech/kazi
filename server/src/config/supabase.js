import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import { env, isSupabaseConfigured } from './env.js';

let adminClient = null;

export function getSupabaseAdmin() {
  if (!isSupabaseConfigured()) {
    const err = new Error('Supabase is not configured yet. Please set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in .env.');
    err.statusCode = 503;
    throw err;
  }

  if (!adminClient) {
    adminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  }
  return adminClient;
}

export function createSupabaseAnonClient() {
  if (!isSupabaseConfigured()) {
    const err = new Error('Supabase is not configured yet. Please set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in .env.');
    err.statusCode = 503;
    throw err;
  }

  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}

function sanitizeFilename(name = 'document') {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

export async function uploadDocumentToStorage({ bucket, ownerFolder, filename, buffer, contentType }) {
  const supabase = getSupabaseAdmin();
  const safeName = sanitizeFilename(filename);
  const uniqueId = crypto.randomBytes(6).toString('hex');
  const storagePath = `${ownerFolder}/${Date.now()}_${uniqueId}_${safeName}`;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(storagePath, buffer, {
      contentType: contentType || 'application/octet-stream',
      upsert: false
    });

  if (error) {
    const err = new Error(`Document upload failed: ${error.message}`);
    err.statusCode = 500;
    throw err;
  }

  let publicUrl = null;
  if (bucket === 'public-media') {
    const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
    publicUrl = data?.publicUrl || null;
  }

  return {
    bucket,
    storage_path: storagePath,
    file_name: filename,
    content_type: contentType || 'application/octet-stream',
    public_url: publicUrl,
    uploaded_at: new Date().toISOString()
  };
}

export async function createSignedStorageUrl(bucket, storagePath, expiresInSeconds = 900) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error) {
    const err = new Error(`Unable to generate signed document URL: ${error.message}`);
    err.statusCode = 500;
    throw err;
  }
  return data.signedUrl;
}
