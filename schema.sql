-- Mesa: reservations slice (A + B). Postgres 15+, designed for Supabase.
-- Conventions: uuid ids, timestamptz in UTC, money as integer minor units + currency,
-- org_id on every table (RLS key), explicit ON DELETE rules, indexes on every FK.

create extension if not exists btree_gist;   -- exclusion constraints on uuid + range
create extension if not exists citext;       -- case-insensitive email / slug
create extension if not exists pgcrypto;     -- gen_random_bytes for public tokens

-- ---------------------------------------------------------------- helpers
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------------------------------------------------------------- tenancy
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country char(2) not null default 'ES',          -- ISO 3166-1 alpha-2, legal home of the business
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table venues (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  slug citext not null unique,                    -- public URL /r/{slug}
  country char(2) not null,                       -- DO for Punta Cana, ES for Spain
  timezone text not null,                         -- IANA: America/Santo_Domingo, Europe/Madrid
  currency char(3) not null,                      -- DOP, EUR
  default_locale text not null default 'es',
  locales text[] not null default array['es','en'],
  phone text,                                     -- E.164
  email citext,
  address jsonb not null default '{}',
  -- booking policy
  party_size_min smallint not null default 1 check (party_size_min >= 1),
  party_size_max smallint not null default 40 check (party_size_max >= party_size_min),   -- hard cap accepted online
  large_party_over smallint not null default 10 check (large_party_over >= 1),             -- above this: request only, staff contact the guest within 24h
  slot_interval_min smallint not null default 15 check (slot_interval_min in (5,10,15,20,30,60)),
  default_duration_min smallint not null default 90 check (default_duration_min between 15 and 480),
  min_notice_min integer not null default 60 check (min_notice_min >= 0),
  horizon_days smallint not null default 60 check (horizon_days between 1 and 365),
  cancel_cutoff_hours smallint not null default 2 check (cancel_cutoff_hours >= 0),
  auto_confirm boolean not null default true,
  status text not null default 'active' check (status in ('active','paused','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on venues (org_id);

-- Staff access. venue_id null = all venues of the org.
create table memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null,                          -- auth.users.id (Supabase Auth)
  venue_id uuid references venues(id) on delete cascade,
  role text not null check (role in ('owner','manager','host','staff')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index memberships_unique on memberships (org_id, user_id, coalesce(venue_id, '00000000-0000-0000-0000-000000000000'));
create index on memberships (user_id);
create index on memberships (venue_id);

-- ---------------------------------------------------------------- room
create table zones (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  name text not null,
  sort smallint not null default 0,
  online_bookable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (venue_id, name)
);
create index on zones (org_id);

create table tables (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  zone_id uuid references zones(id) on delete set null,
  area text,                                       -- sub-area inside a zone: 'En el Paseo', 'Playa', '1ª línea'
  name text not null,
  seats_min smallint not null default 1 check (seats_min >= 1),
  seats_max smallint not null check (seats_max >= seats_min),
  shape text not null default 'rect' check (shape in ('rect','round')),
  x real not null default 0, y real not null default 0,
  w real not null default 1, h real not null default 1,
  online_bookable boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (venue_id, name)
);
create index on tables (org_id);
create index on tables (zone_id);

-- Tables that can be pushed together. A 'table' above is the smallest bookable unit (e.g. a 2-seat module);
-- a combo is a named group of units that can be booked as one bigger table (B1 = two 2-seat modules = 4 pax).
-- seats_max may exceed the sum of unit seats when the venue can add chairs (S1: 4 normally, 6 squeezed).
create table table_combos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  name text not null,
  seats_min smallint not null check (seats_min >= 1),
  seats_max smallint not null check (seats_max >= seats_min),
  online_bookable boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (venue_id, name)
);
create index on table_combos (org_id);

create table table_combo_members (
  combo_id uuid not null references table_combos(id) on delete cascade,
  table_id uuid not null references tables(id) on delete cascade,
  org_id uuid not null references organizations(id) on delete cascade,
  primary key (combo_id, table_id)
);
create index on table_combo_members (table_id);
create index on table_combo_members (org_id);

-- ---------------------------------------------------------------- service rules
-- Recurring weekly pattern in the venue's LOCAL time (time-of-day has no timezone).
-- Opening calendars. A date uses the ACTIVE schedule with the highest priority that covers it, and ONLY that one:
-- so a schedule with no shift on a weekday means the venue is closed that weekday (it never falls back to a lower one).
--   recurring_yearly = true : repeats every year using only month/day of from_date..to_date; may wrap the new year (13 Sep -> 21 Jun)
--   recurring_yearly = false: exact dates (Semana Santa 2027, Feria 2027). This is the manual "open these dates" button.
-- Closing specific dates (or one zone) is venue_closures below.
create table venue_schedules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  name text not null,
  priority smallint not null default 10,           -- seasons 10, yearly holidays 50, one-off exceptions 100
  recurring_yearly boolean not null default false,
  from_date date not null,
  to_date date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (recurring_yearly or to_date >= from_date)
);
create index on venue_schedules (org_id);
create index on venue_schedules (venue_id, priority desc);

create table service_shifts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  name text not null,                              -- Lunch, Dinner
  weekdays smallint[] not null check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[] and cardinality(weekdays) > 0), -- 0 = Sunday
  first_seating time not null,
  last_seating time not null check (last_seating >= first_seating),
  duration_min smallint check (duration_min between 15 and 480),  -- null = venue default
  max_covers integer check (max_covers > 0),       -- total guests in shift; null = limited by tables only
  online_bookable boolean not null default true,
  schedule_id uuid not null references venue_schedules(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on service_shifts (org_id);
create index on service_shifts (venue_id);
create index on service_shifts (schedule_id);

create table venue_closures (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  shift_id uuid references service_shifts(id) on delete cascade,  -- null = whole day(s)
  zone_id uuid references zones(id) on delete cascade,            -- null = whole venue; set = only that zone (e.g. Paseo closed by wind)
  date_from date not null,
  date_to date not null check (date_to >= date_from),
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on venue_closures (org_id);
create index on venue_closures (venue_id, date_from, date_to);
create index on venue_closures (shift_id);
create index on venue_closures (zone_id);

-- ---------------------------------------------------------------- guests (CRM core)
create table guests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  email citext,
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),   -- E.164
  locale text not null default 'es',
  allergies text[] not null default '{}',
  notes text,
  tags text[] not null default '{}',
  marketing_consent boolean not null default false,
  marketing_consent_at timestamptz,
  consent_source text,
  visits_count integer not null default 0,
  no_show_count integer not null default 0,
  last_visit_at timestamptz,
  anonymized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
  -- A guest may have neither email nor phone: walk-ins taken at the door. Online bookings always require one (API rule).
);
create unique index guests_org_email on guests (org_id, email) where email is not null;
create unique index guests_org_phone on guests (org_id, phone) where phone is not null;
create index on guests (org_id, last_visit_at desc);

-- ---------------------------------------------------------------- reservations
create table reservations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  guest_id uuid not null references guests(id) on delete restrict,
  guest_name text,                                 -- name given for THIS booking (two people can share one phone number)
  shift_id uuid references service_shifts(id) on delete set null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  party_size smallint not null check (party_size >= 1),
  status text not null default 'confirmed'
    check (status in ('pending','confirmed','seated','completed','cancelled','no_show')),
  source text not null default 'web'
    check (source in ('web','widget','staff','phone','walkin','google')),
  notes text,                                      -- comments from the guest or taken at the phone/door
  staff_notes text,                                -- internal comments, never shown to the guest
  occasion text,
  public_token text not null unique default encode(gen_random_bytes(16), 'hex'),  -- guest manage link
  idempotency_key text,
  -- deposit fields reserved for slice B (payments adapter); unused in the vertical slice
  deposit_cents integer not null default 0 check (deposit_cents >= 0),
  deposit_status text not null default 'none' check (deposit_status in ('none','required','paid','refunded','forfeited')),
  confirmed_at timestamptz,
  seated_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  needs_followup boolean not null default false,   -- large party: no table assigned yet, staff must contact the guest
  followup_due_at timestamptz,
  created_by uuid,                                  -- staff user, null when guest self-served
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_zero_length check (end_at > start_at)
);
create unique index reservations_idem on reservations (venue_id, idempotency_key) where idempotency_key is not null;
create index on reservations (org_id);
create index on reservations (venue_id, start_at);
create index on reservations (venue_id, status, start_at);
create index on reservations (guest_id);
create index reservations_followup on reservations (venue_id, followup_due_at) where needs_followup;
create index on reservations (shift_id);

-- One row per table per reservation. THE double-booking guard:
-- the same table cannot have two overlapping ACTIVE rows. Enforced by Postgres, not by the UI.
create table reservation_tables (
  reservation_id uuid not null references reservations(id) on delete cascade,
  table_id uuid not null references tables(id) on delete restrict,
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  during tstzrange not null,
  active boolean not null default true,
  primary key (reservation_id, table_id),
  constraint no_table_overlap exclude using gist (table_id with =, during with &&) where (active)
);
create index on reservation_tables (table_id);
create index on reservation_tables (org_id);
create index on reservation_tables (venue_id);

-- Keep reservation_tables.during/active in sync with the reservation row.
create or replace function sync_reservation_tables() returns trigger language plpgsql as $$
begin
  update reservation_tables
     set during = tstzrange(new.start_at, new.end_at, '[)'),
         active = new.status in ('pending','confirmed','seated')
   where reservation_id = new.id;
  return new;
end $$;
create trigger reservations_sync after update of start_at, end_at, status on reservations
  for each row execute function sync_reservation_tables();

-- Manual block of a table for a time range (broken umbrella, private event, kept free for a walk-in group...).
-- A blocked table is not offered and cannot be assigned. Blocking a whole zone for a date is a venue_closure with zone_id.
create table table_blocks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  table_id uuid not null references tables(id) on delete cascade,
  during tstzrange not null check (not isempty(during)),
  reason text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on table_blocks (org_id);
create index on table_blocks (venue_id);
create index on table_blocks using gist (table_id, during);

create table waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  guest_id uuid not null references guests(id) on delete cascade,
  shift_id uuid references service_shifts(id) on delete set null,
  service_date date not null,                       -- venue local date
  party_size smallint not null check (party_size >= 1),
  earliest time, latest time,
  status text not null default 'waiting'
    check (status in ('waiting','offered','booked','expired','cancelled')),
  offered_at timestamptz,
  offer_expires_at timestamptz,
  reservation_id uuid references reservations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on waitlist_entries (org_id);
create index on waitlist_entries (venue_id, service_date, status);
create index on waitlist_entries (guest_id);
create index on waitlist_entries (shift_id);
create index on waitlist_entries (reservation_id);

-- ---------------------------------------------------------------- menu (digital menu, read-only for guests)
create table menus (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  name jsonb not null,                              -- {"es":"Carta","en":"Menu"}
  is_active boolean not null default true,
  sort smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on menus (org_id);
create index on menus (venue_id);

create table menu_categories (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  menu_id uuid not null references menus(id) on delete cascade,
  name jsonb not null,
  sort smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on menu_categories (org_id);
create index on menu_categories (menu_id);

create table menu_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  category_id uuid not null references menu_categories(id) on delete cascade,
  name jsonb not null,
  description jsonb not null default '{}',
  price_cents integer not null check (price_cents >= 0),
  -- EU Reg. 1169/2011 list of 14 allergens
  allergens text[] not null default '{}' check (allergens <@ array[
    'gluten','crustaceans','eggs','fish','peanuts','soy','milk','nuts','celery',
    'mustard','sesame','sulphites','lupin','molluscs']::text[]),
  dietary text[] not null default '{}' check (dietary <@ array['vegetarian','vegan','halal','gluten_free']::text[]),
  photo_path text,
  is_available boolean not null default true,
  sort smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on menu_items (org_id);
create index on menu_items (category_id);

-- ---------------------------------------------------------------- messaging outbox
create table messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  reservation_id uuid references reservations(id) on delete cascade,
  guest_id uuid references guests(id) on delete set null,
  channel text not null check (channel in ('email','sms','whatsapp')),
  template text not null,                           -- booking_confirmed, reminder_24h, reconfirm, cancelled, waitlist_offer
  locale text not null default 'es',
  to_address text not null,
  status text not null default 'queued' check (status in ('queued','sending','sent','delivered','failed')),
  provider_message_id text,
  scheduled_for timestamptz not null default now(),
  sent_at timestamptz,
  attempts smallint not null default 0,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on messages (org_id);
create index on messages (venue_id);
create index on messages (reservation_id);
create index on messages (guest_id);
create index messages_due on messages (scheduled_for) where status = 'queued';
create unique index messages_once on messages (reservation_id, template, channel) where reservation_id is not null;

-- Inbound webhooks (Stripe, Twilio, Resend): the same event arrives twice, process once.
create table webhook_events (
  provider text not null,
  event_id text not null,
  received_at timestamptz not null default now(),
  payload jsonb not null default '{}',
  primary key (provider, event_id)
);

create table audit_log (
  id bigint generated always as identity primary key,
  org_id uuid not null references organizations(id) on delete cascade,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  diff jsonb,
  at timestamptz not null default now()
);
create index on audit_log (org_id, at desc);
create index on audit_log (entity, entity_id);

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null unique references organizations(id) on delete cascade,
  plan text not null default 'trial' check (plan in ('trial','start','pro','group')),
  status text not null default 'trialing' check (status in ('trialing','active','past_due','cancelled')),
  billing_customer_id text,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at triggers
do $$
declare t text;
begin
  for t in select table_name from information_schema.columns
           where table_schema='public' and column_name='updated_at'
  loop
    execute format('create trigger %I_touch before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- availability + booking
-- Slot generation and booking happen in ONE transaction per venue-day, serialised with an advisory lock,
-- so two guests cannot take the last cover or the last table at the same time.
-- The exclusion constraint above is the backstop if this function is ever bypassed.

create or replace function schedule_for(p_venue uuid, p_date date) returns uuid language sql stable as $$
  select s.id from venue_schedules s
   where s.venue_id = p_venue and s.is_active
     and case when s.recurring_yearly then
           case when to_char(s.from_date,'MMDD') <= to_char(s.to_date,'MMDD')
                then to_char(p_date,'MMDD') between to_char(s.from_date,'MMDD') and to_char(s.to_date,'MMDD')
                else to_char(p_date,'MMDD') >= to_char(s.from_date,'MMDD') or to_char(p_date,'MMDD') <= to_char(s.to_date,'MMDD') end
         else p_date between s.from_date and s.to_date end
   order by s.priority desc, s.from_date desc limit 1
$$;

create or replace function venue_shift_for(p_venue uuid, p_local_ts timestamp)
returns service_shifts language sql stable as $$
  select s.* from service_shifts s
   where s.venue_id = p_venue and s.is_active
     and extract(dow from p_local_ts)::smallint = any (s.weekdays)
     and p_local_ts::time between s.first_seating and s.last_seating
     and s.schedule_id = schedule_for(p_venue, p_local_ts::date)
     and not exists (
       select 1 from venue_closures c
        where c.venue_id = p_venue and c.zone_id is null
          and p_local_ts::date between c.date_from and c.date_to
          and (c.shift_id is null or c.shift_id = s.id))
   order by s.first_seating limit 1
$$;

-- Choose the tables for a party: the smallest free single table that fits, else the smallest free combo.
-- Skips zones closed for that date/shift (weather). Returns the table ids to lock, or null if nothing fits.
-- Tie-breaks: singles before combos, tables that belong to no combo before combo members, then name.
create or replace function pick_tables(p_venue uuid, p_start timestamptz, p_end timestamptz,
                                       p_party smallint, p_online boolean, p_zone uuid default null)
returns uuid[] language sql stable as $$
  with v as (select timezone from venues where id = p_venue),
  sh as (select (venue_shift_for(p_venue, p_start at time zone v.timezone)).id as shift_id,
                (p_start at time zone v.timezone)::date as d from v),
  closed_zones as (
    select c.zone_id from venue_closures c, sh
     where c.venue_id = p_venue and c.zone_id is not null
       and sh.d between c.date_from and c.date_to
       and (c.shift_id is null or c.shift_id = sh.shift_id)
  ),
  free_tables as (
    select t.* from tables t left join zones z on z.id = t.zone_id
     where t.venue_id = p_venue and t.is_active
       and (not p_online or (t.online_bookable and coalesce(z.online_bookable, true)))
       and (p_zone is null or t.zone_id = p_zone)
       and (t.zone_id is null or t.zone_id not in (select zone_id from closed_zones))
       and not exists (select 1 from reservation_tables rt
                        where rt.table_id = t.id and rt.active and rt.during && tstzrange(p_start, p_end, '[)'))
       and not exists (select 1 from table_blocks b where b.table_id = t.id and b.during && tstzrange(p_start, p_end, '[)'))
  ),
  cand as (
    select array[t.id] as ids, t.seats_max as cap, 0 as is_combo,
           exists (select 1 from table_combo_members m where m.table_id = t.id) as in_combo, t.name as nm
      from free_tables t where p_party between t.seats_min and t.seats_max
    union all
    select array_agg(m.table_id order by m.table_id), c.seats_max, 1, false, c.name
      from table_combos c join table_combo_members m on m.combo_id = c.id
     where c.venue_id = p_venue and c.is_active and (not p_online or c.online_bookable)
       and p_party between c.seats_min and c.seats_max
     group by c.id, c.seats_max, c.name
    having bool_and(m.table_id in (select id from free_tables))
  )
  select ids from cand order by cap, is_combo, in_combo, nm limit 1
$$;

-- Returns the new reservation id. Raises with a stable message the API maps to a 409/422.
create or replace function create_reservation(
  p_venue uuid,
  p_start_at timestamptz,
  p_party smallint,
  p_guest_name text,
  p_guest_email citext,
  p_guest_phone text,
  p_guest_locale text default 'es',
  p_notes text default null,
  p_source text default 'web',
  p_idempotency_key text default null,
  p_created_by uuid default null,
  p_marketing_consent boolean default false,
  p_zone uuid default null,                    -- guest's zone preference (Paseo / Terraza / Salón); null = any
  p_staff_notes text default null,             -- internal comments
  p_tables uuid[] default null                 -- staff only: choose the exact tables instead of automatic assignment
) returns uuid language plpgsql as $$
declare
  v venues%rowtype;
  s service_shifts%rowtype;
  v_local timestamp;
  v_end timestamptz;
  v_guest uuid;
  v_res uuid;
  v_tables uuid[];
  v_large boolean;
  v_used integer;
  v_existing uuid;
begin
  select * into v from venues where id = p_venue and status = 'active';
  if not found then raise exception 'venue_unavailable' using errcode = 'P0001'; end if;

  -- idempotent retry: same key returns the same reservation
  if p_idempotency_key is not null then
    select id into v_existing from reservations where venue_id = p_venue and idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
  end if;

  if p_party < v.party_size_min or p_party > v.party_size_max then
    raise exception 'party_size_out_of_range' using errcode = 'P0001';
  end if;
  if p_source in ('web','widget','google') then
    if p_start_at < now() + make_interval(mins => v.min_notice_min) then
      raise exception 'too_soon' using errcode = 'P0001'; end if;
    if p_start_at > now() + make_interval(days => v.horizon_days) then
      raise exception 'too_far' using errcode = 'P0001'; end if;
  end if;

  v_local := p_start_at at time zone v.timezone;           -- venue-local wall clock
  s := venue_shift_for(p_venue, v_local);
  if s.id is null then raise exception 'no_service_at_time' using errcode = 'P0001'; end if;
  if p_source in ('web','widget','google') and not s.online_bookable then
    raise exception 'not_online_bookable' using errcode = 'P0001'; end if;
  if p_source in ('web','widget','google')      -- online guests use the slot grid; staff can enter any minute inside the service window
     and (extract(epoch from (v_local::time - s.first_seating)) / 60)::int % v.slot_interval_min <> 0 then
    raise exception 'off_slot' using errcode = 'P0001'; end if;

  v_end := p_start_at + make_interval(mins => coalesce(s.duration_min, v.default_duration_min));

  -- serialise bookings for this venue + local date
  perform pg_advisory_xact_lock(hashtextextended(p_venue::text || v_local::date::text, 0));

  -- re-check the idempotency key now that we hold the lock: a parallel retry may have inserted it meanwhile
  if p_idempotency_key is not null then
    select id into v_existing from reservations where venue_id = p_venue and idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
  end if;

  v_large := p_party > v.large_party_over and p_tables is null;           -- request only: no table, no cover check, staff follow up
  if not v_large and s.max_covers is not null and p_source in ('web','widget','google') then
    select coalesce(sum(r.party_size), 0) into v_used
      from reservations r
     where r.venue_id = p_venue and r.shift_id = s.id
       and (r.start_at at time zone v.timezone)::date = v_local::date
       and r.status in ('pending','confirmed','seated');
    if v_used + p_party > s.max_covers then
      raise exception 'shift_full' using errcode = 'P0001'; end if;
  end if;

  if p_tables is not null and p_source not in ('web','widget','google') then
    -- staff picked the tables: they must exist, be active, free and not blocked
    if cardinality(p_tables) = 0 or exists (
         select 1 from unnest(p_tables) as x(tid)
          where not exists (select 1 from tables tb where tb.id = x.tid and tb.venue_id = p_venue and tb.is_active)
             or exists (select 1 from reservation_tables rt where rt.table_id = x.tid and rt.active
                          and rt.during && tstzrange(p_start_at, v_end, '[)'))
             or exists (select 1 from table_blocks b where b.table_id = x.tid
                          and b.during && tstzrange(p_start_at, v_end, '[)'))) then
      raise exception 'table_unavailable' using errcode = 'P0001';
    end if;
    v_tables := p_tables;
  elsif not v_large then
    v_tables := pick_tables(p_venue, p_start_at, v_end, p_party, p_source in ('web','widget','google'), p_zone);
    if v_tables is null then raise exception 'no_table_available' using errcode = 'P0001'; end if;
  end if;

  -- find-or-create the guest (match on email, then phone)
  select id into v_guest from guests
   where org_id = v.org_id and anonymized_at is null
     and ((p_guest_email is not null and email = p_guest_email) or (p_guest_phone is not null and phone = p_guest_phone))
   order by (email = p_guest_email) desc nulls last limit 1;
  if v_guest is null then
    insert into guests (org_id, name, email, phone, locale, marketing_consent, marketing_consent_at, consent_source)
    values (v.org_id, p_guest_name, p_guest_email, p_guest_phone, p_guest_locale, p_marketing_consent,
            case when p_marketing_consent then now() end, case when p_marketing_consent then p_source end)
    returning id into v_guest;
  elsif p_marketing_consent then
    update guests set marketing_consent = true, marketing_consent_at = coalesce(marketing_consent_at, now()),
                      consent_source = coalesce(consent_source, p_source) where id = v_guest;
  end if;

  -- an online guest cannot hold two overlapping bookings under the same name (double submit with a fresh key)
  if p_source in ('web','widget','google') and exists (
       select 1 from reservations x where x.guest_id = v_guest and x.venue_id = p_venue and x.status in ('pending','confirmed','seated')
          and lower(coalesce(x.guest_name, '')) = lower(left(p_guest_name, 80))
          and tstzrange(x.start_at, x.end_at, '[)') && tstzrange(p_start_at, v_end, '[)')) then
    raise exception 'duplicate_booking' using errcode = 'P0001';
  end if;

  insert into reservations (org_id, venue_id, guest_id, shift_id, start_at, end_at, party_size, status,
                            source, notes, idempotency_key, created_by, confirmed_at, needs_followup, followup_due_at, staff_notes, guest_name)
  values (v.org_id, p_venue, v_guest, s.id, p_start_at, v_end, p_party,
          case when v_large or not v.auto_confirm then 'pending' else 'confirmed' end,
          p_source, p_notes, p_idempotency_key, p_created_by,
          case when not v_large and v.auto_confirm then now() end,
          v_large, case when v_large then now() + interval '24 hours' end, p_staff_notes, left(p_guest_name, 80))
  returning id into v_res;

  if v_tables is not null then
    insert into reservation_tables (reservation_id, table_id, org_id, venue_id, during)
    select v_res, tid, v.org_id, p_venue, tstzrange(p_start_at, v_end, '[)') from unnest(v_tables) as tid;
  end if;

  return v_res;
end $$;

-- Slots offered to a guest for a local date + party size (read-only; the booking re-checks everything).
create or replace function available_slots(p_venue uuid, p_date date, p_party smallint, p_zone uuid default null)
returns table (slot_at timestamptz, shift_id uuid) language plpgsql stable as $$
declare
  v venues%rowtype; s service_shifts%rowtype; t time; v_start timestamptz; v_end timestamptz; v_used integer;
begin
  select * into v from venues where id = p_venue and status = 'active';
  if not found then return; end if;
  for s in select * from service_shifts
            where venue_id = p_venue and is_active and online_bookable
              and extract(dow from p_date)::smallint = any (weekdays)
              and schedule_id = schedule_for(p_venue, p_date)
              and not exists (select 1 from venue_closures c where c.venue_id = p_venue and c.zone_id is null
                              and p_date between c.date_from and c.date_to and (c.shift_id is null or c.shift_id = service_shifts.id))
  loop
    t := s.first_seating;
    while t <= s.last_seating loop
      v_start := (p_date + t) at time zone v.timezone;
      v_end   := v_start + make_interval(mins => coalesce(s.duration_min, v.default_duration_min));
      if v_start >= now() + make_interval(mins => v.min_notice_min)
         and v_start <= now() + make_interval(days => v.horizon_days) then
        select coalesce(sum(r.party_size),0) into v_used from reservations r
         where r.venue_id = p_venue and r.shift_id = s.id
           and (r.start_at at time zone v.timezone)::date = p_date and r.status in ('pending','confirmed','seated');
        if p_party > v.large_party_over      -- large party: just the service times, staff will confirm
           or ((s.max_covers is null or v_used + p_party <= s.max_covers)
               and pick_tables(p_venue, v_start, v_end, p_party, true, p_zone) is not null)
        then slot_at := v_start; shift_id := s.id; return next; end if;
      end if;
      t := t + make_interval(mins => v.slot_interval_min);
      exit when t < s.first_seating;                 -- wrapped past midnight
    end loop;
  end loop;
end $$;

-- Assign or change the tables of an existing reservation (large-party requests, moving a booking).
create or replace function assign_tables(p_reservation uuid, p_tables uuid[], p_confirm boolean default true)
returns void language plpgsql as $$
declare r reservations%rowtype; v venues%rowtype;
begin
  select * into r from reservations where id = p_reservation for update;
  if not found or r.status not in ('pending','confirmed','seated') then raise exception 'reservation_not_active' using errcode = 'P0001'; end if;
  select * into v from venues where id = r.venue_id;
  perform pg_advisory_xact_lock(hashtextextended(r.venue_id::text || (r.start_at at time zone v.timezone)::date::text, 0));
  if cardinality(p_tables) = 0 or exists (
       select 1 from unnest(p_tables) as x(tid)
        where not exists (select 1 from tables tb where tb.id = x.tid and tb.venue_id = r.venue_id and tb.is_active)
           or exists (select 1 from table_blocks b where b.table_id = x.tid and b.during && tstzrange(r.start_at, r.end_at, '[)'))) then
    raise exception 'table_unavailable' using errcode = 'P0001';
  end if;
  delete from reservation_tables where reservation_id = p_reservation;
  insert into reservation_tables (reservation_id, table_id, org_id, venue_id, during)   -- exclusion constraint rejects occupied tables
  select p_reservation, tid, r.org_id, r.venue_id, tstzrange(r.start_at, r.end_at, '[)') from unnest(p_tables) as tid;
  update reservations set needs_followup = false,
         status = case when p_confirm and status = 'pending' then 'confirmed' else status end,
         confirmed_at = case when p_confirm then coalesce(confirmed_at, now()) else confirmed_at end
   where id = p_reservation;
end $$;

-- Block tables for a time range. Returns how many active reservations overlap the block.
-- If any overlap and p_force is false it refuses, so the host decides what to do with those guests first.
create or replace function block_tables(p_venue uuid, p_tables uuid[], p_from timestamptz, p_to timestamptz,
                                        p_reason text default null, p_by uuid default null, p_force boolean default false)
returns integer language plpgsql as $$
declare v venues%rowtype; n integer;
begin
  select * into v from venues where id = p_venue;
  if not found or p_to <= p_from then raise exception 'invalid_block' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(p_tables) as x(tid) where not exists (select 1 from tables t where t.id = x.tid and t.venue_id = p_venue)) then
    raise exception 'table_not_in_venue' using errcode = 'P0001'; end if;
  select count(distinct rt.reservation_id) into n from reservation_tables rt
   where rt.table_id = any (p_tables) and rt.active and rt.during && tstzrange(p_from, p_to, '[)');
  if n > 0 and not p_force then raise exception 'conflicts_with_reservations' using errcode = 'P0001'; end if;
  insert into table_blocks (org_id, venue_id, table_id, during, reason, created_by)
  select v.org_id, p_venue, tid, tstzrange(p_from, p_to, '[)'), p_reason, p_by from unnest(p_tables) as tid;
  return n;
end $$;

-- What a closure would affect. Call it BEFORE saving a closure so the host sees "3 reservations affected".
create or replace function closure_conflicts(p_venue uuid, p_from date, p_to date, p_zone uuid default null, p_shift uuid default null)
returns table (reservation_id uuid, start_at timestamptz, party_size smallint, guest_name text, status text, tables text[])
language sql stable as $$
  select r.id, r.start_at, r.party_size, coalesce(r.guest_name, g.name), r.status, array_agg(t.name order by t.name) filter (where t.id is not null)
    from reservations r
    join guests g on g.id = r.guest_id
    left join reservation_tables rt on rt.reservation_id = r.id
    left join tables t on t.id = rt.table_id
   where r.venue_id = p_venue and r.status in ('pending','confirmed','seated')
     and (r.start_at at time zone (select timezone from venues where id = p_venue))::date between p_from and p_to
     and (p_shift is null or r.shift_id = p_shift)
     and (p_zone is null or t.zone_id = p_zone)
   group by r.id, g.name
   order by r.start_at
$$;

-- "Open these dates": creates a one-off schedule (priority 100) with its shifts in one call.
-- p_shifts example: [{"name":"Comida","weekdays":[2,3],"first":"13:30","last":"16:20"}]
create or replace function open_dates(p_venue uuid, p_name text, p_from date, p_to date, p_shifts jsonb)
returns uuid language plpgsql as $$
declare v venues%rowtype; sc uuid; e jsonb;
begin
  select * into v from venues where id = p_venue;
  if not found then raise exception 'venue_unavailable' using errcode = 'P0001'; end if;
  insert into venue_schedules (org_id, venue_id, name, priority, recurring_yearly, from_date, to_date)
  values (v.org_id, p_venue, p_name, 100, false, p_from, p_to) returning id into sc;
  for e in select * from jsonb_array_elements(p_shifts) loop
    insert into service_shifts (org_id, venue_id, schedule_id, name, weekdays, first_seating, last_seating, max_covers, duration_min)
    values (v.org_id, p_venue, sc, e->>'name',
            array(select jsonb_array_elements_text(e->'weekdays')::smallint),
            (e->>'first')::time, (e->>'last')::time, (e->>'max_covers')::integer, (e->>'duration_min')::smallint);
  end loop;
  return sc;
end $$;

-- Who changed what: every manual change to bookings, blocks, closures, calendar and room layout is logged.
create or replace function audit_row() returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb; d jsonb;
begin
  if tg_op = 'DELETE' then r := to_jsonb(old); d := r;
  elsif tg_op = 'INSERT' then r := to_jsonb(new); d := r;
  else r := to_jsonb(new); d := jsonb_build_object('old', to_jsonb(old), 'new', r); end if;
  insert into audit_log (org_id, actor_id, action, entity, entity_id, diff)
  values ((r->>'org_id')::uuid, auth.uid(), tg_op, tg_table_name, (r->>'id')::uuid, d);
  return null;
end $$;
do $$
declare t text;
begin
  foreach t in array array['reservations','table_blocks','venue_closures','venue_schedules','service_shifts','zones','tables','table_combos']
  loop
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function audit_row()', t, t);
  end loop;
end $$;

-- GDPR/RGPD erasure: keep the booking history for the venue's stats, remove the person.
create or replace function anonymize_guest(p_guest uuid) returns void language sql as $$
  update reservations set guest_name = 'Anonymised', notes = null, staff_notes = null where guest_id = p_guest;
  update guests set name = 'Anonymised', email = null, phone = null, allergies = '{}', notes = null,
         tags = '{}', marketing_consent = false, anonymized_at = now() where id = p_guest;
$$;

-- ---------------------------------------------------------------- row level security
-- Staff read/write only inside their org. Guests NEVER touch tables directly:
-- the public booking pages call server routes (service role) that use create_reservation()/available_slots().
create or replace function is_member(p_org uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.org_id = p_org and m.user_id = auth.uid())
$$;
create or replace function has_role(p_org uuid, p_roles text[]) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.org_id = p_org and m.user_id = auth.uid() and m.role = any (p_roles))
$$;

do $$
declare t text;
begin
  -- config tables: everyone in the org reads, owner/manager write
  foreach t in array array['venues','zones','tables','table_combos','table_combo_members','venue_schedules','service_shifts','menus','menu_categories','menu_items','subscriptions','memberships']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select to authenticated using (is_member(%s))', t||'_sel', t, 'org_id');
    execute format('create policy %I on %I for all to authenticated using (has_role(org_id, array[''owner'',''manager''])) with check (has_role(org_id, array[''owner'',''manager'']))', t||'_mgr', t);
  end loop;
  -- operational tables: owner/manager/host/staff read+write
  foreach t in array array['guests','reservations','reservation_tables','waitlist_entries','messages']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all to authenticated using (is_member(org_id)) with check (is_member(org_id))', t||'_ops', t);
  end loop;
  -- host-level controls (weather closures, blocking a table during service): owner/manager/host write, everyone in the org reads
  foreach t in array array['venue_closures','table_blocks']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select to authenticated using (is_member(org_id))', t||'_sel', t);
    execute format('create policy %I on %I for all to authenticated using (has_role(org_id, array[''owner'',''manager'',''host''])) with check (has_role(org_id, array[''owner'',''manager'',''host'']))', t||'_host', t);
  end loop;
  -- organizations / audit: read for members
  alter table organizations enable row level security;
  create policy organizations_sel on organizations for select to authenticated using (is_member(id));
  alter table audit_log enable row level security;
  create policy audit_sel on audit_log for select to authenticated using (has_role(org_id, array['owner','manager']));
  alter table webhook_events enable row level security;   -- no policy: service role only
end $$;
