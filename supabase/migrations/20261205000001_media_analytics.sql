-- Media (Cloudinary + photo categories), site analytics and owner-dashboard functions.

-- ---------------------------------------------------------------------------
-- Photos: categories, per-room-type photos, Cloudinary storage
-- ---------------------------------------------------------------------------
create type public.photo_category as enum (
  'building', 'room', 'washroom', 'kitchen', 'common_area', 'surroundings', 'other'
);

alter table public.listing_photos
  add column storage text not null default 'supabase' check (storage in ('supabase', 'cloudinary')),
  add column public_id text,
  add column url text,
  add column width int,
  add column height int,
  add column category public.photo_category not null default 'room',
  add column room_type_id uuid references public.listing_room_types (id) on delete set null,
  add column caption text check (caption is null or char_length(caption) <= 120),
  alter column storage_path drop not null;

alter table public.listing_photos
  add constraint photo_location_valid check (
    (storage = 'supabase' and storage_path is not null)
    or (
      storage = 'cloudinary'
      and url like 'https://res.cloudinary.com/%'
      -- Only images uploaded into this listing's own folder can be attached to it.
      and public_id like ('aframora/listings/' || listing_id::text || '/%')
    )
  );

create index photos_room_type_idx on public.listing_photos (room_type_id);

-- ---------------------------------------------------------------------------
-- Site analytics (privacy-friendly: no IPs, no user ids; daily-rotating visitor hash)
-- ---------------------------------------------------------------------------
create table public.site_events (
  id bigserial primary key,
  event text not null check (event in ('page_view', 'search', 'listing_view')),
  path text check (path is null or char_length(path) <= 200),
  listing_id uuid references public.listings (id) on delete set null,
  area_id int references public.areas (id) on delete set null,
  referrer_host text check (referrer_host is null or char_length(referrer_host) <= 100),
  device text check (device in ('mobile', 'desktop')),
  visitor_hash text,
  created_at timestamptz not null default now()
);
create index site_events_created_idx on public.site_events (created_at desc);
create index site_events_listing_idx on public.site_events (listing_id, created_at desc);
create index site_events_area_idx on public.site_events (area_id);

alter table public.site_events enable row level security;
create policy "admins read site events" on public.site_events
  for select to authenticated using ((select private.is_admin()));
grant select on public.site_events to authenticated;

create or replace function public.api_track_event(
  p_token text,
  p_event text,
  p_path text default null,
  p_listing uuid default null,
  p_area int default null,
  p_referrer text default null,
  p_device text default null,
  p_visitor text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.check_api_token(p_token);
  insert into public.site_events (event, path, listing_id, area_id, referrer_host, device, visitor_hash)
  values (
    p_event,
    left(p_path, 200),
    (select id from public.listings where id = p_listing),
    (select id from public.areas where id = p_area),
    left(p_referrer, 100),
    case when p_device in ('mobile', 'desktop') then p_device end,
    left(p_visitor, 64)
  );
end;
$$;
revoke execute on function public.api_track_event(text, text, text, uuid, int, text, text, text) from public;
grant execute on function public.api_track_event(text, text, text, uuid, int, text, text, text) to anon;

-- Listing view counts for providers (their own listings only).
create or replace function public.my_listing_stats(p_days int default 30)
returns table (listing_id uuid, views bigint, contacts bigint)
language sql stable security definer set search_path = ''
as $$
  select l.id,
    (select count(*) from public.site_events e
      where e.listing_id = l.id and e.event = 'listing_view'
        and e.created_at > now() - make_interval(days => p_days)),
    (select count(*) from public.contact_clicks c
      where c.listing_id = l.id and c.created_at > now() - make_interval(days => p_days))
  from public.listings l
  where l.provider_id = (select auth.uid());
$$;
revoke execute on function public.my_listing_stats(int) from public, anon;
grant execute on function public.my_listing_stats(int) to authenticated;

-- ---------------------------------------------------------------------------
-- Owner dashboard
-- ---------------------------------------------------------------------------
create or replace function public.admin_overview(p_days int default 30)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 7), 365);
  v_from timestamptz := date_trunc('day', now()) - make_interval(days => v_days - 1);
  v_prev timestamptz := v_from - make_interval(days => v_days);
  v_reconfirm int := private.setting_int('reconfirm_days', 14);
  v_hide int := private.setting_int('stale_hide_days', 28);
begin
  if not private.is_admin() then
    raise exception 'administrators only' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'days', v_days,
    'totals', jsonb_build_object(
      'users', (select count(*) from public.profiles),
      'students', (select count(*) from public.profiles where role = 'student'),
      'providers', (select count(*) from public.provider_profiles),
      'admins', (select count(*) from public.profiles where role = 'admin'),
      'listings', (select count(*) from public.listings),
      'live', (select count(*) from public.listings where moderation_status = 'published'
                 and last_confirmed_at > now() - make_interval(days => v_hide)),
      'live_fresh', (select count(*) from public.listings where moderation_status = 'published'
                 and last_confirmed_at > now() - make_interval(days => v_reconfirm)),
      'beds_listed', (select coalesce(sum(rt.available_beds), 0) from public.listing_room_types rt
                 join public.listings l on l.id = rt.listing_id where l.moderation_status = 'published'),
      'pending_review', (select count(*) from public.listings where moderation_status = 'pending_review'),
      'open_reports', (select count(*) from public.reports where status in ('open', 'investigating')),
      'avg_review_hours', (
        select round(avg(extract(epoch from (m.created_at - l.submitted_at)) / 3600)::numeric, 1)
          from public.moderation_actions m join public.listings l on l.id = m.listing_id
         where m.action in ('approve', 'reject', 'request_changes') and l.submitted_at is not null
           and m.created_at > now() - interval '30 days')
    ),
    -- Current period vs the period before it, for trend arrows.
    'period', jsonb_build_object(
      'visitors', (select count(distinct visitor_hash) from public.site_events where created_at >= v_from),
      'visitors_prev', (select count(distinct visitor_hash) from public.site_events where created_at >= v_prev and created_at < v_from),
      'listing_views', (select count(*) from public.site_events where event = 'listing_view' and created_at >= v_from),
      'listing_views_prev', (select count(*) from public.site_events where event = 'listing_view' and created_at >= v_prev and created_at < v_from),
      'contacts', (select count(*) from public.contact_clicks where created_at >= v_from),
      'contacts_prev', (select count(*) from public.contact_clicks where created_at >= v_prev and created_at < v_from),
      'signups', (select count(*) from public.profiles where created_at >= v_from),
      'signups_prev', (select count(*) from public.profiles where created_at >= v_prev and created_at < v_from),
      'new_listings', (select count(*) from public.listings where created_at >= v_from),
      'new_listings_prev', (select count(*) from public.listings where created_at >= v_prev and created_at < v_from),
      'reports', (select count(*) from public.reports where created_at >= v_from),
      'reports_prev', (select count(*) from public.reports where created_at >= v_prev and created_at < v_from),
      'searches', (select count(*) from public.site_events where event = 'search' and created_at >= v_from)
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', to_char(d, 'YYYY-MM-DD'),
        'visitors', (select count(distinct visitor_hash) from public.site_events e where e.created_at >= d and e.created_at < d + interval '1 day'),
        'listing_views', (select count(*) from public.site_events e where e.event = 'listing_view' and e.created_at >= d and e.created_at < d + interval '1 day'),
        'contacts', (select count(*) from public.contact_clicks c where c.created_at >= d and c.created_at < d + interval '1 day'),
        'signups', (select count(*) from public.profiles p where p.created_at >= d and p.created_at < d + interval '1 day'),
        'new_listings', (select count(*) from public.listings l where l.created_at >= d and l.created_at < d + interval '1 day'),
        'approvals', (select count(*) from public.moderation_actions m where m.action = 'approve' and m.created_at >= d and m.created_at < d + interval '1 day')
      ) order by d)
      from generate_series(v_from, date_trunc('day', now()), interval '1 day') d
    ),
    'listings_by_status', (
      select coalesce(jsonb_object_agg(moderation_status::text, n), '{}'::jsonb)
      from (select moderation_status, count(*) n from public.listings group by 1) s
    ),
    'freshness', jsonb_build_object(
      'fresh', (select count(*) from public.listings where moderation_status = 'published'
                  and last_confirmed_at > now() - make_interval(days => v_reconfirm)),
      'needs_confirmation', (select count(*) from public.listings where moderation_status = 'published'
                  and last_confirmed_at <= now() - make_interval(days => v_reconfirm)
                  and last_confirmed_at > now() - make_interval(days => v_hide)),
      'hidden_stale', (select count(*) from public.listings where moderation_status = 'published'
                  and last_confirmed_at <= now() - make_interval(days => v_hide))
    ),
    'areas', (
      select coalesce(jsonb_agg(x order by x.live desc, x.name), '[]'::jsonb) from (
        select a.name,
          count(distinct l.id) filter (where l.moderation_status = 'published') as live,
          percentile_cont(0.5) within group (order by rt.price_ghs)
            filter (where l.moderation_status = 'published' and rt.payment_period = 'academic_year') as median_year_price,
          (select count(*) from public.contact_clicks c join public.listings l2 on l2.id = c.listing_id
            where l2.area_id = a.id and c.created_at >= v_from) as contacts,
          (select count(*) from public.site_events e join public.listings l3 on l3.id = e.listing_id
            where l3.area_id = a.id and e.event = 'listing_view' and e.created_at >= v_from) as views
        from public.areas a
        left join public.listings l on l.area_id = a.id
        left join public.listing_room_types rt on rt.listing_id = l.id
        where a.active
        group by a.id, a.name
      ) x
    ),
    'top_listings', (
      select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select l.id, l.title, l.moderation_status,
          (select count(*) from public.site_events e where e.listing_id = l.id and e.event = 'listing_view' and e.created_at >= v_from) as views,
          (select count(*) from public.contact_clicks c where c.listing_id = l.id and c.created_at >= v_from) as contacts
        from public.listings l
        order by contacts desc, views desc
        limit 10
      ) t where t.views > 0 or t.contacts > 0
    ),
    'referrers', (
      select coalesce(jsonb_agg(r), '[]'::jsonb) from (
        select coalesce(referrer_host, 'direct') as source, count(distinct visitor_hash) as visitors
        from public.site_events where created_at >= v_from
        group by 1 order by 2 desc limit 8
      ) r
    ),
    'devices', (
      select coalesce(jsonb_object_agg(coalesce(device, 'unknown'), n), '{}'::jsonb) from (
        select device, count(distinct visitor_hash) n from public.site_events where created_at >= v_from group by 1
      ) d
    ),
    'channels', (
      select coalesce(jsonb_object_agg(channel::text, n), '{}'::jsonb) from (
        select channel, count(*) n from public.contact_clicks where created_at >= v_from group by 1
      ) c
    )
  );
end;
$$;

create or replace function public.admin_activity(p_limit int default 50)
returns table (at timestamptz, kind text, summary text, listing_id uuid, actor text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'administrators only' using errcode = '42501';
  end if;
  return query
  select * from (
    select p.created_at, 'signup'::text,
           coalesce(p.full_name, 'Someone') || ' joined as ' || p.role::text, null::uuid, u.email::text
      from public.profiles p join auth.users u on u.id = p.id
    union all
    select pp.created_at, 'provider', pp.display_name || ' set up a provider profile (' || pp.provider_type::text || ')',
           null::uuid, pp.phone
      from public.provider_profiles pp
    union all
    select l.submitted_at, 'submitted', '“' || l.title || '” submitted for review', l.id,
           (select display_name from public.provider_profiles where user_id = l.provider_id)
      from public.listings l where l.submitted_at is not null
    union all
    select m.created_at, 'moderation',
           replace(m.action, '_', ' ') || coalesce(' — ' || (select '“' || title || '”' from public.listings where id = m.listing_id), '')
             || coalesce(': ' || m.reason, ''),
           m.listing_id, (select coalesce(full_name, 'admin') from public.profiles where id = m.admin_id)
      from public.moderation_actions m
    union all
    select r.created_at, 'report', 'Report (' || r.reason::text || ') on “' || l.title || '”', r.listing_id, null
      from public.reports r join public.listings l on l.id = r.listing_id
  ) a(at, kind, summary, listing_id, actor)
  where a.at is not null
  order by a.at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

create or replace function public.admin_users(p_search text default null, p_limit int default 100)
returns table (
  id uuid, email text, full_name text, role public.user_role, created_at timestamptz,
  last_sign_in_at timestamptz, confirmed boolean, provider_name text, listings bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'administrators only' using errcode = '42501';
  end if;
  return query
  select p.id, u.email::text, p.full_name, p.role, p.created_at, u.last_sign_in_at,
         u.email_confirmed_at is not null, pp.display_name,
         (select count(*) from public.listings l where l.provider_id = p.id)
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.provider_profiles pp on pp.user_id = p.id
   where p_search is null or p_search = ''
      or u.email ilike '%' || p_search || '%'
      or p.full_name ilike '%' || p_search || '%'
      or pp.display_name ilike '%' || p_search || '%'
   order by p.created_at desc
   limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

create or replace function public.admin_set_role(p_user uuid, p_role public.user_role)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'administrators only' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) and p_role <> 'admin' then
    raise exception 'you cannot remove your own admin access';
  end if;
  if p_role = 'provider' and not exists (select 1 from public.provider_profiles where user_id = p_user) then
    raise exception 'this user has no provider profile yet';
  end if;
  update public.profiles set role = p_role where id = p_user;
  insert into public.moderation_actions (provider_id, admin_id, action, reason)
  values ((select user_id from public.provider_profiles where user_id = p_user), (select auth.uid()),
          'role_' || p_role::text, (select email from auth.users where id = p_user));
end;
$$;

revoke execute on function public.admin_overview(int) from public, anon;
revoke execute on function public.admin_activity(int) from public, anon;
revoke execute on function public.admin_users(text, int) from public, anon;
revoke execute on function public.admin_set_role(uuid, public.user_role) from public, anon;
grant execute on function public.admin_overview(int) to authenticated;
grant execute on function public.admin_activity(int) to authenticated;
grant execute on function public.admin_users(text, int) to authenticated;
grant execute on function public.admin_set_role(uuid, public.user_role) to authenticated;
