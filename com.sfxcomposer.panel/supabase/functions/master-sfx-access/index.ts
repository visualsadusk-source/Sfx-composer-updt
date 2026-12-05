// Supabase Edge Function: master-sfx-access
// Server-side authorization gate for the 6GB Master SFX Library and premium assets.
// Explicitly rejects trial tokens and verifies paid activation_token against DB.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' }
  });
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'POST required' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const bucket = Deno.env.get('MASTER_SFX_BUCKET') ?? 'master-sfx-library';
  if (!supabaseUrl || !serviceRoleKey) {
    return json(500, { ok: false, code: 'SERVER_CONFIG_ERROR', message: 'Missing server configuration.' });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, code: 'BAD_JSON', message: 'Invalid JSON body.' });
  }

  // Explicitly reject trial tokens
  if (body.trial_token || !body.activation_token) {
    return json(403, {
      ok: false,
      code: 'TRIAL_RESTRICTED',
      message: 'The 6GB Master SFX Library and premium assets require a paid SFX Composer Pro license.'
    });
  }

  const activationToken = String(body.activation_token || '').trim();
  const deviceId = String(body.device_id || '').trim();
  const assetPath = String(body.asset_path || '').replace(/^\/+/, '').trim();
  if (!assetPath || assetPath.includes('..')) {
    return json(400, { ok: false, code: 'INVALID_ASSET_PATH', message: 'Invalid asset path.' });
  }

  const tokenHash = await sha256Hex(activationToken);
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const { data: authRes, error: authErr } = await admin.rpc('sfx_verify_paid_asset_access', {
    p_token_hash: tokenHash,
    p_device_id: deviceId
  });

  if (authErr || !authRes || !authRes.ok) {
    return json(403, {
      ok: false,
      code: (authRes && authRes.code) || 'PAID_LICENSE_REQUIRED',
      message: (authRes && authRes.message) || 'Paid license verification failed.'
    });
  }

  const { data: signed, error: signErr } = await admin.storage.from(bucket).createSignedUrl(assetPath, 120);
  if (signErr || !signed?.signedUrl) {
    return json(404, { ok: false, code: 'ASSET_UNAVAILABLE', message: signErr?.message || 'Asset not found.' });
  }

  return json(200, { ok: true, signed_url: signed.signedUrl, expires_in: 120 });
});
