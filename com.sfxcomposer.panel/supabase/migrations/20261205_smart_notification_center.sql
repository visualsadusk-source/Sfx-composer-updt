-- ============================================================================
-- SFX COMPOSER PRO — SMART NOTIFICATION & ANNOUNCEMENT CENTER
-- Copyright (c) 2026 SFX Composer. All rights reserved.
-- Official Website: https://sfxcomposer.in/
-- Project: wyjazmiihwjlrkggeeez
--
-- IMPORTANT: Review and apply explicitly when approved.
-- Security:
--   - Strict Row-Level Security (RLS) on all tables.
--   - Only authorized creator_admins can publish, edit, or deactivate notices.
--   - External action URLs restricted to http:// or https:// only (no javascript:).
--   - No service-role keys ever exposed to clients.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Remote Notifications & Product Announcements Table
create table if not exists public.sfx_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  message text not null check (length(trim(message)) between 1 and 4000),
  category text not null default 'announcement'
    check (category in ('announcement', 'update', 'important')),
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  min_plugin_version text check (
    min_plugin_version is null or min_plugin_version ~ '^[0-9]+(\.[0-9]+){1,3}$'
  ),
  action_label text check (
    action_label is null or length(trim(action_label)) between 1 and 60
  ),
  action_url text check (
    action_url is null or action_url ~* '^https?://[^\s<>"]+$'
  ),
  is_active boolean not null default true,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Optimized partial index for active notification feeds ordered by publication date
create index if not exists idx_sfx_notifications_active_feed
  on public.sfx_notifications (published_at desc)
  where is_active = true;

create index if not exists idx_sfx_notifications_category
  on public.sfx_notifications (category, published_at desc)
  where is_active = true;

-- 2. Per-User / Per-Device Read Receipts Table
create table if not exists public.sfx_notification_reads (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.sfx_notifications(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  device_id text check (device_id is null or length(trim(device_id)) between 4 and 128),
  plugin_version text,
  read_at timestamptz not null default now(),
  constraint sfx_notification_reads_actor_chk check (user_id is not null or device_id is not null)
);

create unique index if not exists uq_sfx_notif_reads_user
  on public.sfx_notification_reads (notification_id, user_id)
  where user_id is not null;

create unique index if not exists uq_sfx_notif_reads_device
  on public.sfx_notification_reads (notification_id, device_id)
  where device_id is not null;

create index if not exists idx_sfx_notif_reads_user_lookup
  on public.sfx_notification_reads (user_id, read_at desc)
  where user_id is not null;

-- 3. Automatic updated_at trigger
create or replace function public.sfx_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_sfx_notifications_touch on public.sfx_notifications;
create trigger trg_sfx_notifications_touch
  before update on public.sfx_notifications
  for each row execute function public.sfx_touch_updated_at();

-- 4. Row-Level Security Policies
alter table public.sfx_notifications enable row level security;
alter table public.sfx_notification_reads enable row level security;

-- Public/authenticated clients can read ONLY active, published, non-expired notifications
drop policy if exists "sfx_notifications_public_read" on public.sfx_notifications;
create policy "sfx_notifications_public_read" on public.sfx_notifications
  for select
  to anon, authenticated
  using (
    is_active = true
    and published_at <= now()
    and (expires_at is null or expires_at > now())
  );

-- Authorized creator_admins can view all notifications (including inactive/scheduled/expired)
drop policy if exists "sfx_notifications_admin_select" on public.sfx_notifications;
create policy "sfx_notifications_admin_select" on public.sfx_notifications
  for select
  to authenticated
  using (
    exists (
      select 1 from public.creator_admins ca
      where lower(ca.email) = lower((select auth.jwt()) ->> 'email')
    )
  );

-- Only authorized creator_admins can insert, update, or delete notifications
drop policy if exists "sfx_notifications_admin_insert" on public.sfx_notifications;
create policy "sfx_notifications_admin_insert" on public.sfx_notifications
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.creator_admins ca
      where lower(ca.email) = lower((select auth.jwt()) ->> 'email')
    )
  );

drop policy if exists "sfx_notifications_admin_update" on public.sfx_notifications;
create policy "sfx_notifications_admin_update" on public.sfx_notifications
  for update
  to authenticated
  using (
    exists (
      select 1 from public.creator_admins ca
      where lower(ca.email) = lower((select auth.jwt()) ->> 'email')
    )
  )
  with check (
    exists (
      select 1 from public.creator_admins ca
      where lower(ca.email) = lower((select auth.jwt()) ->> 'email')
    )
  );

drop policy if exists "sfx_notifications_admin_delete" on public.sfx_notifications;
create policy "sfx_notifications_admin_delete" on public.sfx_notifications
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.creator_admins ca
      where lower(ca.email) = lower((select auth.jwt()) ->> 'email')
    )
  );

-- Authenticated users can read & write only their own read receipts
drop policy if exists "sfx_notification_reads_own_select" on public.sfx_notification_reads;
create policy "sfx_notification_reads_own_select" on public.sfx_notification_reads
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "sfx_notification_reads_own_insert" on public.sfx_notification_reads;
create policy "sfx_notification_reads_own_insert" on public.sfx_notification_reads
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- Admins can view aggregate read receipts
drop policy if exists "sfx_notification_reads_admin_select" on public.sfx_notification_reads;
create policy "sfx_notification_reads_admin_select" on public.sfx_notification_reads
  for select
  to authenticated
  using (
    exists (
      select 1 from public.creator_admins ca
      where lower(ca.email) = lower((select auth.jwt()) ->> 'email')
    )
  );

-- 5. Safe RPC for Idempotent Read-Receipt Recording (authenticated user or anonymous device)
create or replace function public.sfx_mark_notification_read(
  p_notification_id uuid,
  p_device_id text default null,
  p_plugin_version text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_device text := nullif(trim(coalesce(p_device_id, '')), '');
begin
  if p_notification_id is null then
    return jsonb_build_object('ok', false, 'error', 'MISSING_NOTIFICATION_ID');
  end if;

  if v_uid is null and v_clean_device is null then
    return jsonb_build_object('ok', false, 'error', 'MISSING_ACTOR');
  end if;

  if not exists (select 1 from public.sfx_notifications where id = p_notification_id) then
    return jsonb_build_object('ok', false, 'error', 'NOTIFICATION_NOT_FOUND');
  end if;

  if v_uid is not null then
    insert into public.sfx_notification_reads (notification_id, user_id, device_id, plugin_version)
    values (p_notification_id, v_uid, v_clean_device, p_plugin_version)
    on conflict (notification_id, user_id) where user_id is not null
    do update set read_at = now(), plugin_version = coalesce(excluded.plugin_version, public.sfx_notification_reads.plugin_version);
  else
    insert into public.sfx_notification_reads (notification_id, device_id, plugin_version)
    values (p_notification_id, v_clean_device, p_plugin_version)
    on conflict (notification_id, device_id) where device_id is not null
    do update set read_at = now(), plugin_version = coalesce(excluded.plugin_version, public.sfx_notification_reads.plugin_version);
  end if;

  return jsonb_build_object('ok', true, 'notification_id', p_notification_id);
end;
$$;

revoke all on function public.sfx_mark_notification_read(uuid, text, text) from public;
grant execute on function public.sfx_mark_notification_read(uuid, text, text) to anon, authenticated;
