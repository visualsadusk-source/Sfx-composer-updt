// Supabase Edge Function: device-trial
// Enforces ECDSA P-256 signature verification, atomic nonce replay protection,
// rate limiting, fail-closed TRIAL_SIGNING_SECRET, key-ID rotation, and
// server-side trial token verification.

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

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function verifyDeviceSignature(spkiBase64: string, message: string, sigBase64: string): Promise<boolean> {
  try {
    const keyBytes = base64ToBytes(spkiBase64);
    const sigBytes = base64ToBytes(sigBase64);
    const key = await crypto.subtle.importKey(
      'spki',
      keyBytes,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      sigBytes,
      new TextEncoder().encode(message)
    );
  } catch {
    return false;
  }
}

async function signTrialToken(payload: Record<string, unknown>, secret: string, keyId: string): Promise<string> {
  const tokenObj = { v: 1, kid: keyId, ...payload };
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(tokenObj))));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  return `${encoded}.${bytesToHex(new Uint8Array(sig))}`;
}

async function verifyTrialToken(
  token: string,
  secretsByKid: Record<string, string>
): Promise<{ valid: boolean; payload?: Record<string, unknown>; reason?: string }> {
  const parts = String(token || '').split('.');
  if (parts.length !== 2 || !parts[0] || !/^[0-9a-f]{64}$/i.test(parts[1])) {
    return { valid: false, reason: 'MALFORMED_TOKEN' };
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(decodeURIComponent(escape(atob(parts[0]))));
  } catch {
    return { valid: false, reason: 'BAD_PAYLOAD' };
  }
  const kid = String(parsed.kid || 'k1');
  const secret = secretsByKid[kid];
  if (!secret) {
    return { valid: false, reason: 'UNKNOWN_KEY_ID' };
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const sigOk = await crypto.subtle.verify('HMAC', key, hexToBytes(parts[1]), new TextEncoder().encode(parts[0]));
  if (!sigOk) {
    return { valid: false, reason: 'INVALID_HMAC' };
  }
  const expMs = new Date(String(parsed.trial_expires_at || '')).getTime();
  if (!Number.isFinite(expMs) || Date.now() >= expMs) {
    return { valid: false, reason: 'TRIAL_EXPIRED' };
  }
  return { valid: true, payload: parsed };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'POST required' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const signingSecret = Deno.env.get('TRIAL_SIGNING_SECRET') ?? '';
  const signingKid = Deno.env.get('TRIAL_SIGNING_KEY_ID') ?? 'k1';
  const prevSecret = Deno.env.get('TRIAL_SIGNING_SECRET_PREVIOUS') ?? '';
  const prevKid = Deno.env.get('TRIAL_SIGNING_PREVIOUS_KEY_ID') ?? 'k0';

  // Fail closed if TRIAL_SIGNING_SECRET is missing (never fall back to service_role!)
  if (!supabaseUrl || !serviceRoleKey || !signingSecret || signingSecret.length < 32) {
    return json(500, { ok: false, code: 'SERVER_CONFIG_ERROR', message: 'Server signing configuration incomplete.' });
  }

  const secretsByKid: Record<string, string> = { [signingKid]: signingSecret };
  if (prevSecret && prevSecret.length >= 32) secretsByKid[prevKid] = prevSecret;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, code: 'BAD_JSON', message: 'Invalid JSON body.' });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';

  // Server-side Trial Token Verification mode (checks HMAC, key ID, expiry, AND live revocation)
  if (body.action === 'verify') {
    const token = String(body.trial_token || '').trim();
    const check = await verifyTrialToken(token, secretsByKid);
    if (!check.valid || !check.payload) {
      return json(401, { ok: false, code: check.reason || 'INVALID_TRIAL_TOKEN', message: 'Trial session invalid or expired.' });
    }
    const devId = String(check.payload.device_id || '');
    const { data: devRow } = await admin
      .from('device_trial_registry')
      .select('id, trial_status, registration_status, trial_expires_at')
      .eq('id', devId)
      .maybeSingle();

    if (!devRow || devRow.trial_status === 'revoked' || devRow.registration_status === 'revoked') {
      return json(403, { ok: false, code: 'DEVICE_REVOKED', message: 'Trial access for this device has been revoked.' });
    }
    if (Date.now() >= new Date(devRow.trial_expires_at).getTime() || devRow.trial_status === 'expired') {
      return json(403, { ok: false, code: 'TRIAL_EXPIRED', server_now: new Date().toISOString(), message: '72-hour trial has expired.' });
    }
    return json(200, {
      ok: true,
      code: 'TRIAL_ACTIVE',
      device_id: devRow.id,
      trial_expires_at: devRow.trial_expires_at,
      server_now: new Date().toISOString(),
      entitlements: { master_sfx_library: false, premium_sfx_download: false, core_features: true }
    });
  }

  const fp = String(body.fingerprint_hash || '').trim();
  const pubKey = String(body.device_public_key || '').trim();
  const sig = String(body.signature || '').trim();
  const nonce = String(body.nonce || '').trim();
  const ts = Number(body.timestamp || 0);

  if (!fp || !pubKey || !sig || !nonce || !Number.isFinite(ts)) {
    return json(400, { ok: false, code: 'MISSING_FIELDS', message: 'Missing cryptographic device attestation fields.' });
  }

  // 1. Replay window check (+/- 5 minutes)
  if (Math.abs(Date.now() - ts) > 5 * 60 * 1000) {
    return json(401, { ok: false, code: 'STALE_TIMESTAMP', message: 'Request timestamp expired. Check system clock.' });
  }

  // 2. Verify ECDSA P-256 signature
  const canonicalMsg = `${nonce}:${ts}:${fp}`;
  const sigValid = await verifyDeviceSignature(pubKey, canonicalMsg, sig);
  if (!sigValid) {
    return json(401, { ok: false, code: 'INVALID_SIGNATURE', message: 'Device cryptographic signature verification failed.' });
  }

  // 3. Atomic nonce replay protection
  const { data: nonceOk, error: nonceErr } = await admin.rpc('sfx_consume_trial_nonce', {
    p_nonce: nonce,
    p_fingerprint_hash: fp,
    p_ttl_seconds: 300
  });
  if (nonceErr || nonceOk !== true) {
    await admin.from('device_trial_audit_log').insert({
      fingerprint_hash: fp,
      event_type: 'replay_rejected',
      reason: 'Reused or invalid nonce rejected',
      ip_address: ip
    });
    return json(401, { ok: false, code: 'NONCE_REPLAYED', message: 'Duplicate or replayed request rejected.' });
  }

  // 4. Sliding-window rate limit (max 15 requests / 5 min per IP + fingerprint)
  const bucketKey = `trial:${ip}:${fp.slice(0, 16)}`;
  const { data: rl } = await admin.from('device_trial_rate_limits').select('*').eq('bucket_key', bucketKey).maybeSingle();
  const nowMs = Date.now();
  if (rl && nowMs - new Date(rl.window_start).getTime() < 5 * 60 * 1000) {
    if (rl.hits >= 15) {
      await admin.from('device_trial_audit_log').insert({
        fingerprint_hash: fp,
        event_type: 'rate_limited',
        reason: 'Too many trial registration requests',
        ip_address: ip
      });
      return json(429, { ok: false, code: 'RATE_LIMITED', message: 'Too many requests. Please wait a few minutes.' });
    }
    await admin.from('device_trial_rate_limits').update({ hits: rl.hits + 1 }).eq('bucket_key', bucketKey);
  } else {
    await admin.from('device_trial_rate_limits').upsert({ bucket_key: bucketKey, hits: 1, window_start: new Date().toISOString() });
  }

  // 5. Atomic registry check / registration
  const signals = (body.signal_hashes && typeof body.signal_hashes === 'object') ? body.signal_hashes as Record<string, unknown> : {};
  const { data: rpcRes, error: rpcErr } = await admin.rpc('sfx_register_or_check_trial', {
    p_fingerprint_hash: fp,
    p_device_public_key: pubKey,
    p_tpm_key_hash: signals.tpm_key_hash ? String(signals.tpm_key_hash) : null,
    p_motherboard_uuid_hash: signals.motherboard_uuid_hash ? String(signals.motherboard_uuid_hash) : null,
    p_bios_uuid_hash: signals.bios_uuid_hash ? String(signals.bios_uuid_hash) : null,
    p_platform_id_hash: signals.platform_id_hash ? String(signals.platform_id_hash) : null,
    p_device_name: body.device_name ? String(body.device_name).slice(0, 120) : null,
    p_platform: body.platform ? String(body.platform).slice(0, 32) : null,
    p_ip_address: ip
  });

  if (rpcErr || !rpcRes) {
    return json(500, { ok: false, code: 'REGISTRY_ERROR', message: rpcErr?.message || 'Trial registry unavailable.' });
  }

  if (!rpcRes.ok) {
    return json(200, rpcRes);
  }

  const trialToken = await signTrialToken({
    device_id: rpcRes.device_id,
    fingerprint_hash: fp,
    first_activated_at: rpcRes.first_activated_at,
    trial_expires_at: rpcRes.trial_expires_at,
    entitlements: rpcRes.entitlements
  }, signingSecret, signingKid);

  return json(200, { ...rpcRes, trial_token: trialToken });
});
