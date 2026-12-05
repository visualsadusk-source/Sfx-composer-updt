-- ============================================================================
-- SFX COMPOSER — HARDWARE-BOUND ONE-TIME 72-HOUR FREE TRIAL REGISTRY
-- Project: wyjazmiihwjlrkggeeez
-- Enforces 1 trial per physical computer via atomic server-side RPCs & RLS.
-- ============================================================================

create extension if not exists pgcrypto;

create table if not exists public.device_trial_registry (
  id uuid primary key default gen_random_uuid(),
  fingerprint_hash text not null unique,
  device_public_key text not null unique,
  tpm_key_hash text,
  motherboard_uuid_hash text,
  bios_uuid_hash text,
  platform_id_hash text,
  device_name text,
  platform text,
  first_activated_at timestamptz not null default now(),
  trial_expires_at timestamptz not null default (now() + interval '72 hours'),
  trial_status text not null default 'active'
    check (trial_status in ('active', 'expired', 'revoked', 'converted', 'recovered')),
  registration_status text not null default 'registered'
    check (registration_status in ('registered', 'revoked', 'pending_recovery')),
  recovery_count int not null default 0,
  last_seen_at timestamptz not null default now(),
  notes text
);

create index if not exists idx_dtr_tpm on public.device_trial_registry (tpm_key_hash) where tpm_key_hash is not null;
create index if not exists idx_dtr_mb on public.device_trial_registry (motherboard_uuid_hash) where motherboard_uuid_hash is not null;
create index if not exists idx_dtr_bios on public.device_trial_registry (bios_uuid_hash) where bios_uuid_hash is not null;
create index if not exists idx_dtr_plat on public.device_trial_registry (platform_id_hash) where platform_id_hash is not null;
create index if not exists idx_dtr_status on public.device_trial_registry (trial_status, trial_expires_at);

create table if not exists public.device_trial_audit_log (
  id uuid primary key default gen_random_uuid(),
  device_id uuid references public.device_trial_registry(id) on delete set null,
  fingerprint_hash text not null,
  event_type text not null,
  reason text,
  ip_address text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_dtal_created on public.device_trial_audit_log (created_at desc);
create index if not exists idx_dtal_fp on public.device_trial_audit_log (fingerprint_hash);

create table if not exists public.device_trial_rate_limits (
  bucket_key text primary key,
  hits int not null default 1,
  window_start timestamptz not null default now()
);

create table if not exists public.device_trial_nonces (
  nonce text primary key,
  fingerprint_hash text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_dtn_expires on public.device_trial_nonces (expires_at);

-- Strict Row-Level Security: only creator_admins can read; clients use Edge Functions ONLY
alter table public.device_trial_registry enable row level security;
alter table public.device_trial_audit_log enable row level security;
alter table public.device_trial_rate_limits enable row level security;
alter table public.device_trial_nonces enable row level security;

drop policy if exists "creator_admins_read_dtr" on public.device_trial_registry;
create policy "creator_admins_read_dtr" on public.device_trial_registry
  for select using (
    exists (select 1 from public.creator_admins ca where lower(ca.email) = lower(auth.jwt() ->> 'email'))
  );

drop policy if exists "creator_admins_read_dtal" on public.device_trial_audit_log;
create policy "creator_admins_read_dtal" on public.device_trial_audit_log
  for select using (
    exists (select 1 from public.creator_admins ca where lower(ca.email) = lower(auth.jwt() ->> 'email'))
  );

-- Atomic Server-Side Trial Registration & Verification
create or replace function public.sfx_register_or_check_trial(
  p_fingerprint_hash text,
  p_device_public_key text,
  p_tpm_key_hash text default null,
  p_motherboard_uuid_hash text default null,
  p_bios_uuid_hash text default null,
  p_platform_id_hash text default null,
  p_device_name text default null,
  p_platform text default null,
  p_ip_address text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_existing public.device_trial_registry%rowtype;
  v_match_score int := 0;
  v_new_id uuid;
  v_expires timestamptz;
begin
  if p_fingerprint_hash is null or length(trim(p_fingerprint_hash)) < 32 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_FINGERPRINT', 'message', 'Invalid hardware fingerprint.');
  end if;
  if p_device_public_key is null or length(trim(p_device_public_key)) < 32 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PUBLIC_KEY', 'message', 'Invalid device public key.');
  end if;

  -- Serialize concurrent requests for the same fingerprint
  perform pg_advisory_xact_lock(hashtext(p_fingerprint_hash));

  -- 1. Exact match on fingerprint_hash, device_public_key, or TPM key hash
  select * into v_existing
  from public.device_trial_registry
  where fingerprint_hash = p_fingerprint_hash
     or device_public_key = p_device_public_key
     or (p_tpm_key_hash is not null and tpm_key_hash = p_tpm_key_hash)
  limit 1;

  -- 2. Resilient multi-signal match (minor hardware change / Windows reinstall / user switch)
  if not found then
    select *,
      (case when p_motherboard_uuid_hash is not null and motherboard_uuid_hash = p_motherboard_uuid_hash then 1 else 0 end) +
      (case when p_bios_uuid_hash is not null and bios_uuid_hash = p_bios_uuid_hash then 1 else 0 end) +
      (case when p_platform_id_hash is not null and platform_id_hash = p_platform_id_hash then 1 else 0 end) as score
    into v_existing
    from public.device_trial_registry
    where (p_motherboard_uuid_hash is not null and motherboard_uuid_hash = p_motherboard_uuid_hash)
       or (p_bios_uuid_hash is not null and bios_uuid_hash = p_bios_uuid_hash)
       or (p_platform_id_hash is not null and platform_id_hash = p_platform_id_hash)
    order by
      ((case when p_motherboard_uuid_hash is not null and motherboard_uuid_hash = p_motherboard_uuid_hash then 1 else 0 end) +
       (case when p_bios_uuid_hash is not null and bios_uuid_hash = p_bios_uuid_hash then 1 else 0 end) +
       (case when p_platform_id_hash is not null and platform_id_hash = p_platform_id_hash then 1 else 0 end)) desc,
      first_activated_at asc
    limit 1;

    if found then
      v_match_score :=
        (case when p_motherboard_uuid_hash is not null and v_existing.motherboard_uuid_hash = p_motherboard_uuid_hash then 1 else 0 end) +
        (case when p_bios_uuid_hash is not null and v_existing.bios_uuid_hash = p_bios_uuid_hash then 1 else 0 end) +
        (case when p_platform_id_hash is not null and v_existing.platform_id_hash = p_platform_id_hash then 1 else 0 end);

      if v_match_score < 2 then
        -- Ambiguous single-signal match: do NOT grant a new trial
        insert into public.device_trial_audit_log (device_id, fingerprint_hash, event_type, reason, ip_address)
        values (v_existing.id, p_fingerprint_hash, 'ambiguous_hardware', 'Single supporting signal matched existing device; manual recovery required.', p_ip_address);

        return jsonb_build_object(
          'ok', false,
          'code', 'AMBIGUOUS_HARDWARE',
          'server_now', v_now,
          'message', 'Hardware identity could not be unambiguously verified. Contact support for authorized device recovery.'
        );
      end if;
    end if;
  end if;

  if v_existing.id is not null then
    update public.device_trial_registry
    set last_seen_at = v_now
    where id = v_existing.id;

    if v_existing.trial_status = 'revoked' or v_existing.registration_status = 'revoked' then
      insert into public.device_trial_audit_log (device_id, fingerprint_hash, event_type, reason, ip_address)
      values (v_existing.id, p_fingerprint_hash, 'rejected_revoked', 'Device trial revoked by administrator.', p_ip_address);

      return jsonb_build_object(
        'ok', false,
        'code', 'DEVICE_REVOKED',
        'device_id', v_existing.id,
        'server_now', v_now,
        'message', 'Trial access for this computer has been revoked.'
      );
    end if;

    if v_now >= v_existing.trial_expires_at or v_existing.trial_status = 'expired' then
      update public.device_trial_registry
      set trial_status = 'expired'
      where id = v_existing.id and trial_status = 'active';

      insert into public.device_trial_audit_log (device_id, fingerprint_hash, event_type, reason, ip_address)
      values (v_existing.id, p_fingerprint_hash, 'rejected_expired', '72-hour trial has already expired on this device.', p_ip_address);

      return jsonb_build_object(
        'ok', false,
        'code', 'TRIAL_EXPIRED',
        'device_id', v_existing.id,
        'first_activated_at', v_existing.first_activated_at,
        'trial_expires_at', v_existing.trial_expires_at,
        'server_now', v_now,
        'message', 'Your one-time 72-hour free trial on this computer has expired. Please activate a paid license.'
      );
    end if;

    insert into public.device_trial_audit_log (device_id, fingerprint_hash, event_type, reason, ip_address)
    values (v_existing.id, p_fingerprint_hash, 'verified', 'Existing active trial verified.', p_ip_address);

    return jsonb_build_object(
      'ok', true,
      'code', 'TRIAL_ACTIVE',
      'is_new', false,
      'device_id', v_existing.id,
      'first_activated_at', v_existing.first_activated_at,
      'trial_expires_at', v_existing.trial_expires_at,
      'server_now', v_now,
      'entitlements', jsonb_build_object(
        'master_sfx_library', false,
        'premium_sfx_download', false,
        'core_features', true
      )
    );
  end if;

  -- First-time eligible physical computer: grant one 72-hour trial
  v_expires := v_now + interval '72 hours';
  insert into public.device_trial_registry (
    fingerprint_hash, device_public_key, tpm_key_hash,
    motherboard_uuid_hash, bios_uuid_hash, platform_id_hash,
    device_name, platform, first_activated_at, trial_expires_at,
    trial_status, registration_status, last_seen_at
  )
  values (
    p_fingerprint_hash, p_device_public_key, p_tpm_key_hash,
    p_motherboard_uuid_hash, p_bios_uuid_hash, p_platform_id_hash,
    p_device_name, p_platform, v_now, v_expires,
    'active', 'registered', v_now
  )
  returning id into v_new_id;

  insert into public.device_trial_audit_log (device_id, fingerprint_hash, event_type, reason, ip_address)
  values (v_new_id, p_fingerprint_hash, 'registered', 'One-time 72-hour trial activated.', p_ip_address);

  return jsonb_build_object(
    'ok', true,
    'code', 'TRIAL_ACTIVE',
    'is_new', true,
    'device_id', v_new_id,
    'first_activated_at', v_now,
    'trial_expires_at', v_expires,
    'server_now', v_now,
    'entitlements', jsonb_build_object(
      'master_sfx_library', false,
      'premium_sfx_download', false,
      'core_features', true
    )
  );
end;
$$;

-- Admin RPC: Revoke a device trial
create or replace function public.sfx_admin_revoke_trial(p_device_id uuid, p_reason text default 'Revoked by admin')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fp text;
begin
  if not exists (select 1 from public.creator_admins ca where lower(ca.email) = lower(auth.jwt() ->> 'email')) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Admin privileges required.');
  end if;

  update public.device_trial_registry
  set trial_status = 'revoked', registration_status = 'revoked', notes = p_reason
  where id = p_device_id
  returning fingerprint_hash into v_fp;

  if v_fp is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Device not found.');
  end if;

  insert into public.device_trial_audit_log (device_id, fingerprint_hash, event_type, reason)
  values (p_device_id, v_fp, 'admin_revoked', p_reason);

  return jsonb_build_object('ok', true, 'device_id', p_device_id);
end;
$$;

-- Admin RPC: Authorized device replacement / trial recovery
create or replace function public.sfx_admin_recover_trial(
  p_device_id uuid,
  p_reason text default 'Authorized recovery'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fp text;
  v_now timestamptz := now();
begin
  if not exists (select 1 from public.creator_admins ca where lower(ca.email) = lower(auth.jwt() ->> 'email')) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Admin privileges required.');
  end if;

  update public.device_trial_registry
  set trial_status = 'active',
      registration_status = 'registered',
      trial_expires_at = greatest(trial_expires_at, v_now + interval '72 hours'),
      recovery_count = recovery_count + 1,
      notes = p_reason
  where id = p_device_id
  returning fingerprint_hash into v_fp;

  if v_fp is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Device not found.');
  end if;

  insert into public.device_trial_audit_log (device_id, fingerprint_hash, event_type, reason)
  values (p_device_id, v_fp, 'admin_recovered', p_reason);

  return jsonb_build_object('ok', true, 'device_id', p_device_id);
end;
$$;

-- Atomic Nonce Replay Protection (service_role only)
create or replace function public.sfx_consume_trial_nonce(
  p_nonce text,
  p_fingerprint_hash text,
  p_ttl_seconds int default 300
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_consumed text;
begin
  if p_nonce is null or length(trim(p_nonce)) < 16 then
    return false;
  end if;

  delete from public.device_trial_nonces where expires_at < now();

  insert into public.device_trial_nonces (nonce, fingerprint_hash, expires_at)
  values (trim(p_nonce), coalesce(p_fingerprint_hash, ''), now() + make_interval(secs => greatest(60, p_ttl_seconds)))
  on conflict (nonce) do nothing
  returning nonce into v_consumed;

  return v_consumed is not null;
end;
$$;

-- Server-side Paid Asset Authorization Check (rejects trial_tokens; paid activation only)
create or replace function public.sfx_verify_paid_asset_access(
  p_token_hash text,
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_res jsonb;
begin
  if p_token_hash is null or length(trim(p_token_hash)) < 32 then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Paid license activation required.');
  end if;
  -- Delegate to existing paid license token verification RPC if present
  select public.sfx_verify_token_v2(p_token_hash, p_device_id) into v_res;
  if v_res is not null and coalesce((v_res ->> 'ok')::boolean, false) then
    return jsonb_build_object('ok', true, 'plan', 'pro');
  end if;
  return jsonb_build_object('ok', false, 'code', 'PAID_LICENSE_REQUIRED', 'message', '6GB Master SFX Library requires a paid SFX Composer Pro license.');
exception
  when undefined_function then
    return jsonb_build_object('ok', false, 'code', 'VERIFIER_UNAVAILABLE', 'message', 'License verifier unavailable.');
end;
$$;

-- Revoke direct anon/authenticated execution of trial registration RPCs (Edge Function service_role ONLY)
revoke all on function public.sfx_register_or_check_trial(text,text,text,text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.sfx_consume_trial_nonce(text,text,int) from public, anon, authenticated;
revoke all on function public.sfx_verify_paid_asset_access(text,text) from public, anon, authenticated;

grant execute on function public.sfx_register_or_check_trial(text,text,text,text,text,text,text,text,text) to service_role;
grant execute on function public.sfx_consume_trial_nonce(text,text,int) to service_role;
grant execute on function public.sfx_verify_paid_asset_access(text,text) to service_role;
grant execute on function public.sfx_admin_revoke_trial(uuid,text) to authenticated;
grant execute on function public.sfx_admin_recover_trial(uuid,text) to authenticated;
