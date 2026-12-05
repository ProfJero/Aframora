-- Aframora MVP schema: UCC student accommodation marketplace
-- Roles: student (default), provider (landlord / hostel manager / agent), admin.
-- Security model:
--   * Row-level security on every table.
--   * Providers can only touch their own profile, listings, room types, photos.
--   * Providers can never publish: only admins (via admin_moderate) can.
--   * Material edits to a published listing send it back to review.
--   * The API worker calls api_* functions with a shared token (hashed in private.api_tokens).

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('student', 'provider', 'admin');
create type public.provider_type as enum ('landlord', 'hostel_manager', 'agent');
create type public.account_status as enum ('active', 'suspended');
create type public.accommodation_type as enum ('hostel', 'single_room', 'shared_room', 'apartment');
create type public.payment_period as enum ('month', 'semester', 'academic_year', 'other');
create type public.availability_status as enum ('available', 'limited', 'occupied', 'awaiting_confirmation');
create type public.moderation_status as enum (
  'draft', 'pending_review', 'changes_requested', 'rejected',
  'published', 'paused', 'suspended', 'removed'
);
create type public.report_reason as enum (
  'scam', 'not_available', 'wrong_price', 'wrong_photos', 'wrong_location', 'offensive', 'other'
);
create type public.report_status as enum ('open', 'investigating', 'resolved', 'dismissed');
create type public.contact_channel as enum ('whatsapp', 'phone');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'student',
  full_name text,
  created_at timestamptz not null default now()
);

create table public.provider_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  provider_type public.provider_type not null,
  display_name text not null check (char_length(display_name) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9 ]{9,16}$'),
  whatsapp text check (whatsapp is null or whatsapp ~ '^\+?[0-9 ]{9,16}$'),
  email text,
  description text check (description is null or char_length(description) <= 1000),
  operating_area text,
  agent_licence_no text,
  phone_verified boolean not null default false,
  status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.areas (
  id serial primary key,
  name text not null unique,
  slug text not null unique,
  description text,
  sort_order int not null default 100,
  active boolean not null default true
);

create table public.facilities (
  id serial primary key,
  name text not null unique,
  slug text not null unique,
  sort_order int not null default 100,
  active boolean not null default true
);

create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  title text not null check (char_length(title) between 5 and 100),
  accommodation_type public.accommodation_type not null,
  description text not null check (char_length(description) between 20 and 4000),
  area_id int references public.areas (id),
  area_other text,
  location_detail text not null check (char_length(location_detail) between 3 and 300),
  distance_note text check (distance_note is null or char_length(distance_note) <= 120),
  additional_charges text check (additional_charges is null or char_length(additional_charges) <= 600),
  utilities_included boolean,
  advance_note text check (advance_note is null or char_length(advance_note) <= 200),
  availability public.availability_status not null default 'available',
  moderation_status public.moderation_status not null default 'draft',
  moderation_note text,
  last_confirmed_at timestamptz not null default now(),
  published_at timestamptz,
  submitted_at timestamptz,
  is_featured boolean not null default false,
  featured_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint listing_area_required check (area_id is not null or area_other is not null)
);

-- One listing can have several room options, e.g. "1 in a room", "4 in a room".
create table public.listing_room_types (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  label text not null check (char_length(label) between 2 and 60),
  occupants int not null check (occupants between 1 and 12),
  price_ghs numeric(10, 2) not null check (price_ghs > 0),
  payment_period public.payment_period not null,
  period_note text check (period_note is null or char_length(period_note) <= 120),
  available_beds int check (available_beds is null or available_beds >= 0),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  -- A price must always say what period it covers.
  constraint other_period_needs_note check (payment_period <> 'other' or period_note is not null)
);

create table public.listing_photos (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  storage_path text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.listing_facilities (
  listing_id uuid not null references public.listings (id) on delete cascade,
  facility_id int not null references public.facilities (id) on delete cascade,
  primary key (listing_id, facility_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  reason public.report_reason not null,
  details text check (details is null or char_length(details) <= 1000),
  reporter_contact text check (reporter_contact is null or char_length(reporter_contact) <= 120),
  reporter_ip_hash text,
  status public.report_status not null default 'open',
  resolution text,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.moderation_actions (
  id bigserial primary key,
  listing_id uuid references public.listings (id) on delete cascade,
  provider_id uuid references public.provider_profiles (user_id) on delete cascade,
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null,
  reason text,
  created_at timestamptz not null default now()
);

create table public.contact_clicks (
  id bigserial primary key,
  listing_id uuid not null references public.listings (id) on delete cascade,
  channel public.contact_channel not null,
  created_at timestamptz not null default now()
);

create table private.api_tokens (
  name text primary key,
  token_hash text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index listings_provider_idx on public.listings (provider_id);
create index listings_public_idx on public.listings (moderation_status, last_confirmed_at desc);
create index listings_area_idx on public.listings (area_id);
create index room_types_listing_idx on public.listing_room_types (listing_id);
create index photos_listing_idx on public.listing_photos (listing_id, sort_order);
create index listing_facilities_facility_idx on public.listing_facilities (facility_id);
create index reports_listing_idx on public.reports (listing_id);
create index reports_status_idx on public.reports (status, created_at desc);
create index reports_ip_idx on public.reports (reporter_ip_hash, created_at desc);
create index moderation_listing_idx on public.moderation_actions (listing_id, created_at desc);
create index moderation_provider_idx on public.moderation_actions (provider_id);
create index moderation_admin_idx on public.moderation_actions (admin_id);
create index reports_resolved_by_idx on public.reports (resolved_by);
create index contact_clicks_listing_idx on public.contact_clicks (listing_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helper functions (private schema, not exposed through the API)
-- ---------------------------------------------------------------------------
create or replace function private.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function private.setting_int(p_key text, p_default int)
returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce((select (value #>> '{}')::int from public.app_settings where key = p_key), p_default);
$$;

create or replace function private.check_api_token(p_token text)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_token is null or not exists (
    select 1 from private.api_tokens
    where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  ) then
    raise exception 'invalid api token' using errcode = '42501';
  end if;
end;
$$;

-- Trusted = not an end-user API role (anon/authenticated), or an admin.
-- SECURITY INVOKER on purpose: current_user must be the caller's role.
create or replace function private.is_trusted()
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select current_user not in ('anon', 'authenticated')
      or current_setting('aframora.trusted', true) = 'on'
      or private.is_admin();
$$;

create or replace function private.is_active_provider()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.provider_profiles
                 where user_id = (select auth.uid()) and status = 'active');
$$;

create or replace function private.has_live_listing(p_provider uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.listings
    where provider_id = p_provider
      and moderation_status = 'published'
      and last_confirmed_at > now() - make_interval(days => private.setting_int('stale_hide_days', 28))
  );
$$;

grant usage on schema private to anon, authenticated;
grant execute on function private.is_trusted() to anon, authenticated;
grant execute on function private.is_active_provider() to authenticated;
grant execute on function private.has_live_listing(uuid) to anon, authenticated;
revoke all on all tables in schema private from anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.setting_int(text, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- New auth user -> profile. Self-chosen role may only be student or provider.
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := 'student';
begin
  if new.raw_user_meta_data ->> 'role' = 'provider' then
    v_role := 'provider';
  end if;
  insert into public.profiles (id, role, full_name)
  values (new.id, v_role, left(new.raw_user_meta_data ->> 'full_name', 120));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger provider_profiles_touch before update on public.provider_profiles
  for each row execute function private.touch_updated_at();
create trigger listings_touch before update on public.listings
  for each row execute function private.touch_updated_at();

-- Profiles: users cannot change their own role (only admins can),
-- except the automatic student -> provider upgrade when a provider profile exists.
create or replace function private.guard_profile()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and not private.is_trusted()
     and not (old.role = 'student' and new.role = 'provider'
              and exists (select 1 from public.provider_profiles where user_id = new.id)) then
    raise exception 'only an administrator can change roles' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile();

-- Provider profiles: providers cannot verify or un-suspend themselves.
create or replace function private.guard_provider_profile()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if private.is_trusted() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.phone_verified := false;
    new.status := 'active';
  else
    new.phone_verified := old.phone_verified;
    new.status := old.status;
    if new.phone is distinct from old.phone then
      new.phone_verified := false;
    end if;
  end if;
  return new;
end;
$$;

create trigger provider_profiles_guard before insert or update on public.provider_profiles
  for each row execute function private.guard_provider_profile();

-- Becoming a provider upgrades a student profile to the provider role.
create or replace function private.upgrade_to_provider()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set role = 'provider' where id = new.user_id and role = 'student';
  return new;
end;
$$;

create trigger provider_profiles_upgrade after insert on public.provider_profiles
  for each row execute function private.upgrade_to_provider();

-- Listings: enforce the moderation workflow for non-admins.
create or replace function private.guard_listing()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_material boolean;
begin
  if private.is_trusted() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.provider_id := (select auth.uid());
    if new.moderation_status not in ('draft', 'pending_review') then
      new.moderation_status := 'draft';
    end if;
    new.is_featured := false;
    new.featured_until := null;
    new.published_at := null;
    new.moderation_note := null;
    new.last_confirmed_at := now();
    if new.moderation_status = 'pending_review' then
      new.submitted_at := now();
    end if;
    return new;
  end if;

  -- UPDATE by the owner
  if old.moderation_status in ('suspended', 'removed') then
    raise exception 'this listing has been % by an administrator', old.moderation_status
      using errcode = '42501';
  end if;

  new.provider_id := old.provider_id;
  new.is_featured := old.is_featured;
  new.featured_until := old.featured_until;
  new.published_at := old.published_at;
  new.moderation_note := old.moderation_note;
  new.last_confirmed_at := old.last_confirmed_at;
  new.created_at := old.created_at;

  v_material := (new.title, new.accommodation_type, new.description, new.area_id,
                 new.area_other, new.location_detail, new.distance_note,
                 new.additional_charges, new.utilities_included, new.advance_note)
                is distinct from
                (old.title, old.accommodation_type, old.description, old.area_id,
                 old.area_other, old.location_detail, old.distance_note,
                 old.additional_charges, old.utilities_included, old.advance_note);

  if new.moderation_status is distinct from old.moderation_status then
    if new.moderation_status = 'pending_review' then
      null; -- (re)submitting is always allowed
    elsif new.moderation_status = 'draft'
          and old.moderation_status in ('draft', 'pending_review', 'changes_requested', 'rejected') then
      null;
    elsif new.moderation_status = 'paused' and old.moderation_status = 'published' then
      null;
    elsif new.moderation_status = 'published' and old.moderation_status = 'paused' and not v_material then
      null;
    else
      raise exception 'you cannot change this listing from % to %',
        old.moderation_status, new.moderation_status using errcode = '42501';
    end if;
  end if;

  -- Material changes to a live listing go back to review.
  if v_material and new.moderation_status in ('published', 'paused') then
    new.moderation_status := 'pending_review';
  end if;

  if new.moderation_status = 'pending_review' and old.moderation_status <> 'pending_review' then
    new.submitted_at := now();
  end if;

  return new;
end;
$$;

create trigger listings_guard before insert or update on public.listings
  for each row execute function private.guard_listing();

-- Changing prices, room types, photos or facilities of a live listing sends it back to review.
create or replace function private.child_change_requires_review()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_listing uuid := coalesce(new.listing_id, old.listing_id);
begin
  if private.is_trusted() then
    return coalesce(new, old);
  end if;
  update public.listings
     set moderation_status = 'pending_review'
   where id = v_listing
     and moderation_status in ('published', 'paused');
  return coalesce(new, old);
end;
$$;

create trigger room_types_review after insert or update or delete on public.listing_room_types
  for each row execute function private.child_change_requires_review();
create trigger photos_review after insert or delete on public.listing_photos
  for each row execute function private.child_change_requires_review();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.provider_profiles enable row level security;
alter table public.areas enable row level security;
alter table public.facilities enable row level security;
alter table public.app_settings enable row level security;
alter table public.listings enable row level security;
alter table public.listing_room_types enable row level security;
alter table public.listing_photos enable row level security;
alter table public.listing_facilities enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.contact_clicks enable row level security;

-- profiles
create policy "own profile or admin can read" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "own profile or admin can update" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()))
  with check (id = (select auth.uid()) or (select private.is_admin()));

-- areas / facilities / settings: public read, admin write
create policy "anyone can read areas" on public.areas for select using (true);
create policy "admins manage areas" on public.areas for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "anyone can read facilities" on public.facilities for select using (true);
create policy "admins manage facilities" on public.facilities for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "anyone can read settings" on public.app_settings for select using (true);
create policy "admins manage settings" on public.app_settings for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- listings
create policy "public can read live listings" on public.listings
  for select
  using (
    moderation_status = 'published'
    and last_confirmed_at > now() - make_interval(days => (select private.setting_int('stale_hide_days', 28)))
  );
create policy "owners and admins can read listings" on public.listings
  for select to authenticated
  using (provider_id = (select auth.uid()) or (select private.is_admin()));
create policy "active providers can create listings" on public.listings
  for insert to authenticated
  with check (provider_id = (select auth.uid()) and (select private.is_active_provider()));
create policy "owners and admins can update listings" on public.listings
  for update to authenticated
  using (provider_id = (select auth.uid()) or (select private.is_admin()))
  with check (provider_id = (select auth.uid()) or (select private.is_admin()));
create policy "owners can delete drafts, admins anything" on public.listings
  for delete to authenticated
  using (
    (provider_id = (select auth.uid()) and moderation_status in ('draft', 'rejected'))
    or (select private.is_admin())
  );

-- provider profiles: public can see providers who have a live listing
create policy "public can read providers with live listings" on public.provider_profiles
  for select
  using (status = 'active' and private.has_live_listing(user_id));
create policy "own provider profile or admin" on public.provider_profiles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "users create their own provider profile" on public.provider_profiles
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own provider profile or admin can update" on public.provider_profiles
  for update to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()))
  with check (user_id = (select auth.uid()) or (select private.is_admin()));

-- child tables follow the visibility of their listing (listing RLS applies inside the subquery)
create policy "read room types of visible listings" on public.listing_room_types
  for select using (exists (select 1 from public.listings l where l.id = listing_id));
create policy "owners and admins write room types" on public.listing_room_types
  for all to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id
                 and (l.provider_id = (select auth.uid()) or (select private.is_admin()))))
  with check (exists (select 1 from public.listings l where l.id = listing_id
                 and (l.provider_id = (select auth.uid()) or (select private.is_admin()))));

create policy "read photos of visible listings" on public.listing_photos
  for select using (exists (select 1 from public.listings l where l.id = listing_id));
create policy "owners and admins write photos" on public.listing_photos
  for all to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id
                 and (l.provider_id = (select auth.uid()) or (select private.is_admin()))))
  with check (exists (select 1 from public.listings l where l.id = listing_id
                 and (l.provider_id = (select auth.uid()) or (select private.is_admin()))));

create policy "read facilities of visible listings" on public.listing_facilities
  for select using (exists (select 1 from public.listings l where l.id = listing_id));
create policy "owners and admins write listing facilities" on public.listing_facilities
  for all to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id
                 and (l.provider_id = (select auth.uid()) or (select private.is_admin()))))
  with check (exists (select 1 from public.listings l where l.id = listing_id
                 and (l.provider_id = (select auth.uid()) or (select private.is_admin()))));

-- reports: created through the API worker only; admins manage
create policy "admins read reports" on public.reports
  for select to authenticated using ((select private.is_admin()));
create policy "admins update reports" on public.reports
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- moderation history: admins, and providers for their own listings/account
create policy "admins and affected providers read moderation history" on public.moderation_actions
  for select to authenticated
  using (
    (select private.is_admin())
    or provider_id = (select auth.uid())
    or exists (select 1 from public.listings l where l.id = listing_id and l.provider_id = (select auth.uid()))
  );

-- contact clicks: written by the API worker; owners see their own counts
create policy "owners and admins read contact clicks" on public.contact_clicks
  for select to authenticated
  using (
    (select private.is_admin())
    or exists (select 1 from public.listings l where l.id = listing_id and l.provider_id = (select auth.uid()))
  );

-- Table privileges for the API roles (row-level security still applies).
grant usage on schema public to anon, authenticated;
grant select on public.areas, public.facilities, public.app_settings,
  public.listings, public.listing_room_types, public.listing_photos,
  public.listing_facilities, public.provider_profiles
  to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant insert, update on public.provider_profiles to authenticated;
grant insert, update, delete on public.listings, public.listing_room_types,
  public.listing_photos, public.listing_facilities to authenticated;
grant insert, update, delete on public.areas, public.facilities, public.app_settings to authenticated;
grant usage on sequence public.areas_id_seq, public.facilities_id_seq to authenticated;
grant select, update on public.reports to authenticated;
grant select on public.moderation_actions, public.contact_clicks to authenticated;

-- ---------------------------------------------------------------------------
-- RPC functions
-- ---------------------------------------------------------------------------

-- Provider confirms availability (resets the freshness clock).
create or replace function public.confirm_availability(
  p_listing uuid,
  p_availability public.availability_status default 'available'
) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := now();
begin
  if p_availability = 'awaiting_confirmation' then
    raise exception 'choose available, limited or occupied';
  end if;
  if not exists (
    select 1 from public.listings
    where id = p_listing
      and (provider_id = (select auth.uid()) or private.is_admin())
      and moderation_status not in ('suspended', 'removed')
  ) then
    raise exception 'listing not found' using errcode = '42501';
  end if;
  perform set_config('aframora.trusted', 'on', true);
  update public.listings
     set last_confirmed_at = v_now, availability = p_availability
   where id = p_listing;
  perform set_config('aframora.trusted', 'off', true);
  return v_now;
end;
$$;

-- Admin moderation of a listing, recorded in the audit trail.
create or replace function public.admin_moderate(
  p_listing uuid,
  p_action text,
  p_reason text default null
) returns public.moderation_status
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.moderation_status;
  v_provider uuid;
begin
  if not private.is_admin() then
    raise exception 'administrators only' using errcode = '42501';
  end if;

  v_status := case p_action
    when 'approve' then 'published'
    when 'reject' then 'rejected'
    when 'request_changes' then 'changes_requested'
    when 'suspend' then 'suspended'
    when 'remove' then 'removed'
    when 'reinstate' then 'published'
    else null
  end::public.moderation_status;

  if v_status is null then
    raise exception 'unknown action %', p_action;
  end if;
  if p_action in ('reject', 'request_changes', 'suspend', 'remove')
     and coalesce(btrim(p_reason), '') = '' then
    raise exception 'a reason is required for %', p_action;
  end if;

  update public.listings
     set moderation_status = v_status,
         moderation_note = case when v_status = 'published' then null else p_reason end,
         published_at = case when v_status = 'published' then coalesce(published_at, now()) else published_at end,
         last_confirmed_at = case when v_status = 'published' then now() else last_confirmed_at end,
         availability = case when v_status = 'published' and availability = 'awaiting_confirmation'
                             then 'available' else availability end
   where id = p_listing
   returning provider_id into v_provider;

  if v_provider is null then
    raise exception 'listing not found';
  end if;

  insert into public.moderation_actions (listing_id, provider_id, admin_id, action, reason)
  values (p_listing, v_provider, (select auth.uid()), p_action, p_reason);

  return v_status;
end;
$$;

-- Admin action on a provider account.
create or replace function public.admin_set_provider(
  p_provider uuid,
  p_status public.account_status default null,
  p_phone_verified boolean default null,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'administrators only' using errcode = '42501';
  end if;
  update public.provider_profiles
     set status = coalesce(p_status, status),
         phone_verified = coalesce(p_phone_verified, phone_verified)
   where user_id = p_provider;
  if p_status = 'suspended' then
    update public.listings set moderation_status = 'suspended',
           moderation_note = coalesce(p_reason, 'Provider account suspended')
     where provider_id = p_provider and moderation_status in ('published', 'paused', 'pending_review');
  end if;
  insert into public.moderation_actions (provider_id, admin_id, action, reason)
  values (p_provider, (select auth.uid()),
          concat_ws(' ', case when p_status is not null then 'provider_' || p_status end,
                         case when p_phone_verified is not null then 'phone_verified=' || p_phone_verified end),
          p_reason);
end;
$$;

-- Admin dashboard numbers.
create or replace function public.admin_stats()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_reconfirm int := private.setting_int('reconfirm_days', 14);
begin
  if not private.is_admin() then
    raise exception 'administrators only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'listings_by_status', (select coalesce(jsonb_object_agg(moderation_status::text, n), '{}'::jsonb)
                             from (select moderation_status, count(*) n from public.listings group by 1) s),
    'live_fresh', (select count(*) from public.listings where moderation_status = 'published'
                     and last_confirmed_at > now() - make_interval(days => v_reconfirm)),
    'providers', (select count(*) from public.provider_profiles),
    'open_reports', (select count(*) from public.reports where status in ('open', 'investigating')),
    'contacts_7d', (select count(*) from public.contact_clicks where created_at > now() - interval '7 days'),
    'avg_review_hours', (
      select round(avg(extract(epoch from (m.created_at - l.submitted_at)) / 3600)::numeric, 1)
        from public.moderation_actions m join public.listings l on l.id = m.listing_id
       where m.action in ('approve', 'reject', 'request_changes') and l.submitted_at is not null
         and m.created_at > now() - interval '30 days')
  );
end;
$$;

-- ---- Worker-only functions (require the shared API token) -----------------

create or replace function public.api_submit_report(
  p_token text,
  p_listing uuid,
  p_reason public.report_reason,
  p_details text default null,
  p_contact text default null,
  p_ip_hash text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.check_api_token(p_token);
  if not exists (select 1 from public.listings where id = p_listing and moderation_status = 'published') then
    raise exception 'listing not found';
  end if;
  if p_ip_hash is not null and (
    select count(*) from public.reports
     where reporter_ip_hash = p_ip_hash and created_at > now() - interval '1 hour'
  ) >= private.setting_int('reports_per_hour', 5) then
    raise exception 'too many reports, try again later' using errcode = '54000';
  end if;
  insert into public.reports (listing_id, reason, details, reporter_contact, reporter_ip_hash)
  values (p_listing, p_reason, left(p_details, 1000), left(p_contact, 120), p_ip_hash)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.api_record_contact(
  p_token text,
  p_listing uuid,
  p_channel public.contact_channel
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.check_api_token(p_token);
  insert into public.contact_clicks (listing_id, channel)
  select id, p_channel from public.listings where id = p_listing and moderation_status = 'published';
end;
$$;

-- Daily job: flag listings that have not been reconfirmed.
create or replace function public.api_mark_stale(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_flagged int;
begin
  perform private.check_api_token(p_token);
  perform set_config('aframora.trusted', 'on', true);
  update public.listings
     set availability = 'awaiting_confirmation'
   where moderation_status = 'published'
     and availability <> 'awaiting_confirmation'
     and last_confirmed_at < now() - make_interval(days => private.setting_int('reconfirm_days', 14));
  get diagnostics v_flagged = row_count;
  return jsonb_build_object('flagged', v_flagged, 'ran_at', now());
end;
$$;

revoke execute on function public.api_submit_report(text, uuid, public.report_reason, text, text, text) from public;
revoke execute on function public.api_record_contact(text, uuid, public.contact_channel) from public;
revoke execute on function public.api_mark_stale(text) from public;
grant execute on function public.api_submit_report(text, uuid, public.report_reason, text, text, text) to anon;
grant execute on function public.api_record_contact(text, uuid, public.contact_channel) to anon;
grant execute on function public.api_mark_stale(text) to anon;

revoke execute on function public.admin_moderate(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_provider(uuid, public.account_status, boolean, text) from public, anon;
revoke execute on function public.admin_stats() from public, anon;
revoke execute on function public.confirm_availability(uuid, public.availability_status) from public, anon;
grant execute on function public.admin_moderate(uuid, text, text) to authenticated;
grant execute on function public.admin_set_provider(uuid, public.account_status, boolean, text) to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.confirm_availability(uuid, public.availability_status) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: listing photos
-- Path convention: {provider_user_id}/{listing_id}/{file}.webp
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 3145728, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "providers upload to their own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "providers update their own photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "providers and admins delete photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'listing-photos'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));

-- ---------------------------------------------------------------------------
-- Seed data
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('reconfirm_days', '14'),
  ('stale_hide_days', '28'),
  ('reports_per_hour', '5');

insert into public.areas (name, slug, sort_order) values
  ('UCC Campus (Old Site)', 'ucc-old-site', 1),
  ('UCC Campus (New Site / Science)', 'ucc-new-site', 2),
  ('Amamoma', 'amamoma', 10),
  ('Kwaprow', 'kwaprow', 11),
  ('Apewosika', 'apewosika', 12),
  ('Ayensu', 'ayensu', 13),
  ('Kokoado', 'kokoado', 14),
  ('Duakor', 'duakor', 15),
  ('Pedu', 'pedu', 16),
  ('Abura', 'abura', 17),
  ('Akotokyir', 'akotokyir', 18),
  ('Kakumdo', 'kakumdo', 19),
  ('Ola', 'ola', 20);

insert into public.facilities (name, slug, sort_order) values
  ('Running water', 'water', 1),
  ('Water storage tank', 'water-tank', 2),
  ('Electricity (prepaid meter)', 'prepaid-meter', 3),
  ('Backup generator / solar', 'backup-power', 4),
  ('Private washroom', 'private-washroom', 5),
  ('Shared washroom', 'shared-washroom', 6),
  ('Kitchen', 'kitchen', 7),
  ('Wi-Fi', 'wifi', 8),
  ('Security / CCTV', 'security', 9),
  ('Furnished', 'furnished', 10),
  ('Study area', 'study-area', 11),
  ('Parking', 'parking', 12),
  ('Air conditioning', 'air-conditioning', 13),
  ('Ceiling fan', 'fan', 14),
  ('Laundry area', 'laundry', 15);

-- The API worker's token is NOT stored here. Register its SHA-256 hash with:
--   insert into private.api_tokens (name, token_hash)
--   values ('aframora-api-worker', encode(extensions.digest('<token>', 'sha256'), 'hex'));

-- Storage deletes need SELECT visibility of the object row.
create policy "providers and admins list their photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'listing-photos'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));
