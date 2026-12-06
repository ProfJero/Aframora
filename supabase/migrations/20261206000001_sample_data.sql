-- Sample (demo) listings so the platform can be tried end to end.
-- Everything created here is flagged is_demo and can be removed in one click from the
-- owner dashboard (public.admin_delete_demo), or re-created (public.admin_load_demo).

alter table public.listings add column if not exists is_demo boolean not null default false;
alter table public.provider_profiles add column if not exists is_demo boolean not null default false;

-- Demo photos are static files shipped with the web app (web/public/demo/*).
alter table public.listing_photos drop constraint if exists listing_photos_storage_check;
alter table public.listing_photos add constraint listing_photos_storage_check
  check (storage in ('supabase', 'cloudinary', 'static'));
alter table public.listing_photos drop constraint if exists photo_location_valid;
alter table public.listing_photos add constraint photo_location_valid check (
  (storage = 'supabase' and storage_path is not null)
  or (
    storage = 'cloudinary'
    and url like 'https://res.cloudinary.com/%'
    and public_id like ('aframora/listings/' || listing_id::text || '/%')
  )
  or (storage = 'static' and url ~ '^/demo/[a-z0-9_-]+\.(webp|jpg)$')
);

-- Only trusted code (the seed function, SQL editor) may attach static photos or set is_demo.
create or replace function private.guard_demo_columns()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if private.is_trusted() then return new; end if;
  if tg_table_name = 'listing_photos' and new.storage = 'static' then
    raise exception 'static photos are reserved for sample data';
  end if;
  if tg_table_name in ('listings', 'provider_profiles') then
    if tg_op = 'INSERT' and new.is_demo then raise exception 'is_demo cannot be set'; end if;
    if tg_op = 'UPDATE' and new.is_demo is distinct from old.is_demo then raise exception 'is_demo cannot be changed'; end if;
  end if;
  return new;
end $$;

drop trigger if exists guard_demo on public.listing_photos;
create trigger guard_demo before insert or update on public.listing_photos
  for each row execute function private.guard_demo_columns();
drop trigger if exists guard_demo on public.listings;
create trigger guard_demo before insert or update on public.listings
  for each row execute function private.guard_demo_columns();
drop trigger if exists guard_demo on public.provider_profiles;
create trigger guard_demo before insert or update on public.provider_profiles
  for each row execute function private.guard_demo_columns();

/* ------------------------------------------------------------------------- */

create or replace function private.demo_user(p_email text, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where email = p_email;
  if v_id is not null then return v_id; end if;
  v_id := gen_random_uuid();
  -- Random password nobody knows: these accounts cannot be signed in to.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt(encode(extensions.gen_random_bytes(24), 'hex'), extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name), now(), now(), '', '', '', '');
  return v_id;
end $$;

create or replace function private.seed_demo()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_a uuid; v_b uuid;
  spec jsonb;
  l jsonb; r jsonb; p jsonb;
  v_listing uuid; v_room uuid;
  v_rooms uuid[];
  i int; n int := 0;
begin
  perform set_config('aframora.trusted', 'on', true);
  v_a := private.demo_user('demo-hostels@aframora.test', 'Sample hostel manager');
  v_b := private.demo_user('demo-landlord@aframora.test', 'Sample landlord');
  update public.profiles set role = 'provider' where id in (v_a, v_b);
  insert into public.provider_profiles (user_id, provider_type, display_name, phone, description, operating_area, phone_verified, is_demo)
  values
    (v_a, 'hostel_manager', 'Sample Hostels (demo)', '020 000 0000', 'Sample account used to demonstrate Aframora.', 'Cape Coast', true, true),
    (v_b, 'landlord', 'Sample Landlord (demo)', '020 000 0001', 'Sample account used to demonstrate Aframora.', 'Cape Coast', false, true)
  on conflict (user_id) do nothing;

  spec := $json$[
  {"p":"a","title":"Royal Palm Hostel","type":"hostel","area":"amamoma","loc":"Off the Amamoma main road, behind the Total filling station","dist":"About 7 minutes' walk to the Old Site lecture halls","util":false,"adv":"Full academic year in advance","charges":"Electricity is prepaid (shared per room). GH₵150 maintenance fee per year.","avail":"available","days":1,
   "desc":"A well-run, gated hostel popular with continuing students. Every floor has a reading room and a shared kitchen, water is stored in overhead tanks, and a standby generator covers the corridors and study rooms during outages. Porters are on duty day and night. Quiet hours from 10pm.",
   "fac":["water","water-tank","prepaid-meter","backup-power","shared-washroom","kitchen","wifi","security","study-area","fan"],
   "rooms":[{"l":"1 in a room","o":1,"pr":11000,"pp":"academic_year","b":2},{"l":"2 in a room","o":2,"pr":7500,"pp":"academic_year","b":6},{"l":"4 in a room","o":4,"pr":5200,"pp":"academic_year","b":11}],
   "photos":[["b1","building",null],["r3","room",0],["r5","room",1],["r1","room",2],["w1","washroom",null],["k1","kitchen",null],["c1","common_area",null]]},
  {"p":"a","title":"Science View Lodge","type":"hostel","area":"ayensu","loc":"Ayensu, the road opposite the Science market","dist":"5 minutes' walk to the Science block","util":true,"adv":"One semester in advance","charges":"None","avail":"limited","days":3,
   "desc":"Modern block made for science students: bright rooms with built-in wardrobes and desks, fast Wi-Fi in every room, and a large air-conditioned study lounge open 24 hours. Water and electricity are included in the price.",
   "fac":["water","water-tank","backup-power","private-washroom","wifi","security","furnished","study-area","air-conditioning"],
   "rooms":[{"l":"2 in a room","o":2,"pr":8200,"pp":"academic_year","b":2},{"l":"3 in a room","o":3,"pr":6500,"pp":"academic_year","b":3}],
   "photos":[["b2","building",null],["r4","room",0],["r7","room",1],["w2","washroom",null],["c2","common_area",null]]},
  {"p":"a","title":"Kwaprow Heights Hostel","type":"hostel","area":"kwaprow","loc":"Kwaprow, next to the community clinic","dist":"About 12 minutes' walk, or a short taxi ride to campus","util":false,"adv":"Full academic year in advance","charges":"Electricity is prepaid. GH₵100 for the gate key and room key deposit (refundable).","avail":"available","days":2,
   "desc":"Affordable rooms with balconies in a quiet part of Kwaprow. Bunk-bed rooms suit students who want to keep costs down; the 2-in-a-room option has proper beds and more storage. There is a laundry area on the roof and a shop on the ground floor.",
   "fac":["water","water-tank","prepaid-meter","shared-washroom","kitchen","security","laundry","fan"],
   "rooms":[{"l":"4 in a room (bunks)","o":4,"pr":4800,"pp":"academic_year","b":7},{"l":"2 in a room","o":2,"pr":6900,"pp":"academic_year","b":1}],
   "photos":[["b3","building",null],["r2","room",0],["r6","room",1],["w3","washroom",null],["k2","kitchen",null]]},
  {"p":"b","title":"Self-contained single rooms, Apewosika","type":"single_room","area":"apewosika","loc":"Apewosika, two streets behind the Methodist church","dist":"About 10 minutes' walk to the Old Site","util":false,"adv":"One academic year in advance","charges":"Electricity is prepaid. Water is billed monthly, about GH₵40.","avail":"available","days":5,
   "desc":"Three self-contained rooms in a family compound, each with its own washroom and a small kitchenette. Good for final-year and postgraduate students who want privacy. The landlord lives on site.",
   "fac":["water","prepaid-meter","private-washroom","kitchen","security","parking","fan"],
   "rooms":[{"l":"Self-contained single","o":1,"pr":9500,"pp":"academic_year","b":3}],
   "photos":[["b5","building",null],["r8","room",0],["w2","washroom",null],["k3","kitchen",null]]},
  {"p":"b","title":"2-bedroom student apartment, Kokoado","type":"apartment","area":"kokoado","loc":"Kokoado estates, near the GCB ATM","dist":"About 15 minutes' walk, 5 minutes by taxi","util":false,"adv":"One semester in advance","charges":"Electricity and water are shared between the four tenants.","avail":"available","days":0,
   "desc":"A furnished two-bedroom apartment for four students (two per bedroom) with a living room, a full kitchen and a balcony. Ideal for a group of friends who want to share. Price is per person.",
   "fac":["water","water-tank","prepaid-meter","private-washroom","kitchen","wifi","security","furnished","parking","fan"],
   "rooms":[{"l":"Shared bedroom (2 per room)","o":2,"pr":6000,"pp":"academic_year","b":4}],
   "photos":[["b4","building",null],["r9","common_area",null],["r10","common_area",null],["k1","kitchen",null],["w1","washroom",null],["c3","common_area",null]]},
  {"p":"a","title":"Duakor Budget Hostel","type":"hostel","area":"duakor","loc":"Duakor junction, the yellow building facing the main road","dist":"About 20 minutes' walk, taxis pass the gate","util":true,"adv":"Pay per semester","charges":"None","avail":"limited","days":9,
   "desc":"Simple, clean bunk rooms at one of the lowest prices around campus. Water and electricity are included. Shared washrooms are cleaned daily and there is a common kitchen on each floor.",
   "fac":["water","shared-washroom","kitchen","security","fan"],
   "rooms":[{"l":"4 in a room (bunks)","o":4,"pr":2100,"pp":"semester","b":5}],
   "photos":[["r1","room",0],["w3","washroom",null],["k2","kitchen",null]]}
  ]$json$::jsonb;

  for l in select * from jsonb_array_elements(spec) loop
    if exists (select 1 from public.listings where is_demo and title = l->>'title') then continue; end if;
    insert into public.listings (provider_id, title, accommodation_type, description, area_id, location_detail,
      distance_note, utilities_included, advance_note, additional_charges, availability, is_demo)
    values (case when l->>'p' = 'a' then v_a else v_b end, l->>'title', (l->>'type')::public.accommodation_type,
      l->>'desc', (select id from public.areas where slug = l->>'area'), l->>'loc', l->>'dist',
      (l->>'util')::boolean, l->>'adv', l->>'charges', (l->>'avail')::public.availability_status, true)
    returning id into v_listing;

    v_rooms := '{}';
    i := 0;
    for r in select * from jsonb_array_elements(l->'rooms') loop
      insert into public.listing_room_types (listing_id, label, occupants, price_ghs, payment_period, available_beds, sort_order)
      values (v_listing, r->>'l', (r->>'o')::int, (r->>'pr')::numeric, (r->>'pp')::public.payment_period, (r->>'b')::int, i)
      returning id into v_room;
      v_rooms := v_rooms || v_room;
      i := i + 1;
    end loop;

    i := 0;
    for p in select * from jsonb_array_elements(l->'photos') loop
      insert into public.listing_photos (listing_id, storage, url, category, room_type_id, sort_order)
      values (v_listing, 'static', '/demo/' || (p->>0) || '.webp', (p->>1)::public.photo_category,
        case when jsonb_typeof(p->2) = 'null' then null else v_rooms[(p->>2)::int + 1] end, i);
      i := i + 1;
    end loop;

    insert into public.listing_facilities (listing_id, facility_id)
    select v_listing, f.id from public.facilities f where f.slug in (select jsonb_array_elements_text(l->'fac'));

    update public.listings
       set moderation_status = 'published',
           submitted_at = now() - make_interval(days => (l->>'days')::int + 1),
           published_at = now() - make_interval(days => (l->>'days')::int),
           last_confirmed_at = now() - make_interval(days => (l->>'days')::int)
     where id = v_listing;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.admin_load_demo()
returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if not private.is_admin() then raise exception 'not allowed'; end if;
  v := private.seed_demo();
  insert into public.moderation_actions (admin_id, action, reason)
  values (auth.uid(), 'load_demo', v || ' sample listings added');
  return v;
end $$;

create or replace function public.admin_delete_demo()
returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if not private.is_admin() then raise exception 'not allowed'; end if;
  perform set_config('aframora.trusted', 'on', true);
  select count(*) into v from public.listings where is_demo;
  delete from public.listings where is_demo;
  -- Removing the demo accounts cascades to their profiles.
  delete from auth.users where id in (select user_id from public.provider_profiles where is_demo);
  insert into public.moderation_actions (admin_id, action, reason)
  values (auth.uid(), 'delete_demo', v || ' sample listings removed');
  return v;
end $$;

revoke execute on function public.admin_load_demo() from public, anon;
revoke execute on function public.admin_delete_demo() from public, anon;
grant execute on function public.admin_load_demo() to authenticated;
grant execute on function public.admin_delete_demo() to authenticated;
revoke execute on function private.seed_demo() from public, anon, authenticated;
revoke execute on function private.demo_user(text, text) from public, anon, authenticated;

select private.seed_demo();
