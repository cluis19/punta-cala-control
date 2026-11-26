-- 004: no-show counters + statistics, waiting list, multi-channel reminders (email / SMS / WhatsApp).
-- Run after 003_layout.sql. Safe on a fresh database.

-- ---------------------------------------------------------------- guest counters (no-shows, visits)
create or replace function reservations_guest_counters() returns trigger language plpgsql as $$
begin
  if new.status = 'no_show' and old.status <> 'no_show' then
    update guests set no_show_count = no_show_count + 1 where id = new.guest_id;
  elsif old.status = 'no_show' and new.status <> 'no_show' then
    update guests set no_show_count = greatest(no_show_count - 1, 0) where id = new.guest_id;
  end if;
  if new.status = 'completed' and old.status <> 'completed' then
    update guests set visits_count = visits_count + 1, last_visit_at = new.start_at where id = new.guest_id;
  elsif old.status = 'completed' and new.status <> 'completed' then
    update guests set visits_count = greatest(visits_count - 1, 0) where id = new.guest_id;
  end if;
  return new;
end $$;
drop trigger if exists reservations_counters on reservations;
create trigger reservations_counters after update of status on reservations
  for each row when (old.status is distinct from new.status) execute function reservations_guest_counters();
-- backfill (idempotent)
update guests g set no_show_count = x.n from (select guest_id, count(*) n from reservations where status = 'no_show' group by 1) x where x.guest_id = g.id;
update guests g set visits_count = x.n from (select guest_id, count(*) n from reservations where status = 'completed' group by 1) x where x.guest_id = g.id;

-- ---------------------------------------------------------------- statistics
-- Local dates in the venue time zone. "closed" = attended (seated/completed) + no_show. Future and still-open bookings are reported separately.
create or replace function reservation_stats(p_venue uuid, p_from date, p_to date) returns jsonb language plpgsql stable as $$
declare tz text; res jsonb;
begin
  select timezone into tz from venues where id = p_venue;
  if tz is null then return null; end if;
  with r as (
    select r.*, (r.start_at at time zone tz)::date as d, extract(dow from r.start_at at time zone tz)::int as dow,
           coalesce(sh.name, '—') as shift_name,
           greatest(0, floor(extract(epoch from (r.start_at - r.created_at)) / 86400))::int as lead_days
      from reservations r left join service_shifts sh on sh.id = r.shift_id
     where r.venue_id = p_venue and (r.start_at at time zone tz)::date between p_from and p_to
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'totals', (select jsonb_build_object(
        'bookings', count(*), 'covers', coalesce(sum(party_size), 0),
        'attended', count(*) filter (where status in ('seated','completed')), 'attended_covers', coalesce(sum(party_size) filter (where status in ('seated','completed')), 0),
        'no_show', count(*) filter (where status = 'no_show'), 'no_show_covers', coalesce(sum(party_size) filter (where status = 'no_show'), 0),
        'cancelled', count(*) filter (where status = 'cancelled'), 'cancelled_covers', coalesce(sum(party_size) filter (where status = 'cancelled'), 0),
        'upcoming', count(*) filter (where status in ('confirmed','pending') and start_at > now()),
        'unresolved', count(*) filter (where status = 'confirmed' and start_at <= now()),
        'requests', count(*) filter (where needs_followup)) from r),
    'by_weekday', (select coalesce(jsonb_agg(x order by x.dow), '[]') from (
        select dow, count(*) filter (where status <> 'cancelled') as bookings, coalesce(sum(party_size) filter (where status in ('seated','completed')), 0) as covers,
               count(*) filter (where status = 'no_show') as no_show, count(*) filter (where status in ('seated','completed','no_show')) as closed from r group by dow) x),
    'by_shift', (select coalesce(jsonb_agg(x order by x.shift_name), '[]') from (
        select shift_name, count(*) filter (where status <> 'cancelled') as bookings, coalesce(sum(party_size) filter (where status in ('seated','completed')), 0) as covers,
               count(*) filter (where status = 'no_show') as no_show, count(*) filter (where status in ('seated','completed','no_show')) as closed from r group by shift_name) x),
    'by_source', (select coalesce(jsonb_agg(x order by x.bookings desc), '[]') from (
        select source, count(*) as bookings, count(*) filter (where status = 'no_show') as no_show, count(*) filter (where status = 'cancelled') as cancelled,
               count(*) filter (where status in ('seated','completed','no_show')) as closed from r group by source) x),
    'by_party', (select coalesce(jsonb_agg(x order by x.sort), '[]') from (
        select case when party_size <= 2 then 1 when party_size <= 4 then 2 when party_size <= 6 then 3 when party_size <= 10 then 4 else 5 end as sort,
               case when party_size <= 2 then '1-2' when party_size <= 4 then '3-4' when party_size <= 6 then '5-6' when party_size <= 10 then '7-10' else '11+' end as label,
               count(*) filter (where status <> 'cancelled') as bookings, count(*) filter (where status = 'no_show') as no_show,
               count(*) filter (where status in ('seated','completed','no_show')) as closed from r group by 1, 2) x),
    'by_lead', (select coalesce(jsonb_agg(x order by x.sort), '[]') from (
        select case when lead_days = 0 then 1 when lead_days <= 2 then 2 when lead_days <= 7 then 3 else 4 end as sort,
               case when lead_days = 0 then 'same_day' when lead_days <= 2 then '1-2d' when lead_days <= 7 then '3-7d' else '8d+' end as label,
               count(*) filter (where status <> 'cancelled') as bookings, count(*) filter (where status = 'no_show') as no_show,
               count(*) filter (where status in ('seated','completed','no_show')) as closed from r group by 1, 2) x),
    'daily', (select coalesce(jsonb_agg(x order by x.d), '[]') from (
        select d, count(*) filter (where status <> 'cancelled') as bookings, coalesce(sum(party_size) filter (where status not in ('cancelled','no_show')), 0) as covers,
               count(*) filter (where status = 'no_show') as no_show from r group by d) x),
    'repeat_no_show', (select coalesce(jsonb_agg(x order by x.no_shows desc, x.last_at desc), '[]') from (
        select g.id as guest_id, coalesce(max(r.guest_name) filter (where r.status = 'no_show'), g.name) as name, g.phone, g.email::text as email,
               count(*) as no_shows, g.no_show_count as no_shows_total, g.visits_count as visits, max(r.start_at) as last_at
          from guests g join r on r.guest_id = g.id and r.status = 'no_show'
         where g.anonymized_at is null group by g.id order by count(*) desc limit 20) x)
  ) into res;
  return res;
end $$;

-- ---------------------------------------------------------------- contact channel for a guest
-- p_channels is an ordered preference list (e.g. {whatsapp,sms,email}); the first one the guest can receive wins. One message per event.
create or replace function contact_for(p_guest uuid, p_channels text[]) returns table (channel text, to_address text) language sql stable as $$
  select c, case when c = 'email' then g.email::text else g.phone end
    from guests g, unnest(p_channels) with ordinality as u(c, o)
   where g.id = p_guest and g.anonymized_at is null
     and ((c = 'email' and g.email is not null) or (c in ('sms','whatsapp') and g.phone is not null))
   order by o limit 1
$$;

-- ---------------------------------------------------------------- reminders (replaces the email-only version in 002)
drop function if exists queue_reminders();
create or replace function queue_reminders(p_channels text[] default array['email']) returns integer language plpgsql as $$
declare n integer;
begin
  insert into messages (org_id, venue_id, reservation_id, guest_id, channel, template, locale, to_address, scheduled_for)
  select r.org_id, r.venue_id, r.id, r.guest_id, c.channel, 'reminder_24h', g.locale, c.to_address, now()
    from reservations r join guests g on g.id = r.guest_id
    cross join lateral contact_for(r.guest_id, p_channels) c
   where r.status = 'confirmed' and g.anonymized_at is null
     and r.start_at between now() and now() + interval '24 hours'
     and r.start_at - r.created_at > interval '25 hours'
     and not exists (select 1 from messages m where m.reservation_id = r.id and m.template = 'reminder_24h')   -- one reminder, whatever the channel
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------- waiting list
alter table waitlist_entries add column if not exists guest_name text;
alter table waitlist_entries add column if not exists notes text;
alter table messages add column if not exists waitlist_id uuid references waitlist_entries(id) on delete cascade;
create unique index if not exists messages_once_wl on messages (waitlist_id, template, channel) where waitlist_id is not null;
create index if not exists messages_waitlist on messages (waitlist_id);
alter table messages drop constraint if exists messages_target;
alter table messages add constraint messages_target check (reservation_id is not null or waitlist_id is not null);

create or replace function join_waitlist(
  p_venue uuid, p_date date, p_party smallint, p_shift uuid, p_earliest time, p_latest time,
  p_name text, p_email citext, p_phone text, p_locale text, p_consent boolean, p_notes text default null
) returns uuid language plpgsql as $$
declare v venues%rowtype; v_guest uuid; v_id uuid; v_today date;
begin
  select * into v from venues where id = p_venue and status = 'active';
  if not found then raise exception 'venue_not_found' using errcode = 'P0001'; end if;
  v_today := (now() at time zone v.timezone)::date;
  if p_party < v.party_size_min or p_party > v.large_party_over then raise exception 'party_size_out_of_range' using errcode = 'P0001'; end if;
  if p_date < v_today or p_date > v_today + v.horizon_days then raise exception 'date_out_of_range' using errcode = 'P0001'; end if;
  if not coalesce(p_consent, false) then raise exception 'consent_required' using errcode = 'P0001'; end if;
  if p_email is null and p_phone is null then raise exception 'contact_required' using errcode = 'P0001'; end if;
  if p_earliest is not null and p_latest is not null and p_latest < p_earliest then raise exception 'window_invalid' using errcode = 'P0001'; end if;
  if (select count(*) from waitlist_entries w where w.venue_id = p_venue and w.service_date = p_date and w.status in ('waiting','offered')) >= 60 then
    raise exception 'waitlist_full' using errcode = 'P0001';
  end if;

  select id into v_guest from guests
   where org_id = v.org_id and anonymized_at is null
     and ((p_email is not null and email = p_email) or (p_phone is not null and phone = p_phone))
   order by (email = p_email) desc nulls last limit 1;
  if v_guest is null then
    insert into guests (org_id, name, email, phone, locale) values (v.org_id, p_name, p_email, p_phone, p_locale) returning id into v_guest;
  end if;

  -- the same person waiting twice for the same day and shift: keep one entry (update its window)
  select id into v_id from waitlist_entries
   where venue_id = p_venue and guest_id = v_guest and service_date = p_date and status in ('waiting','offered')
     and shift_id is not distinct from p_shift and lower(coalesce(guest_name, '')) = lower(left(p_name, 80)) limit 1;
  if v_id is not null then
    update waitlist_entries set party_size = p_party, earliest = p_earliest, latest = p_latest, notes = p_notes, updated_at = now() where id = v_id;
    return v_id;
  end if;
  insert into waitlist_entries (org_id, venue_id, guest_id, guest_name, shift_id, service_date, party_size, earliest, latest, notes)
  values (v.org_id, p_venue, v_guest, left(p_name, 80), p_shift, p_date, p_party, p_earliest, p_latest, left(p_notes, 300)) returning id into v_id;
  return v_id;
end $$;

-- Slots that would satisfy a waiting entry right now.
create or replace function waitlist_open_slots(p_entry uuid) returns table (slot_at timestamptz) language plpgsql stable as $$
declare w waitlist_entries%rowtype; tz text;
begin
  select * into w from waitlist_entries where id = p_entry; if not found then return; end if;
  select timezone into tz from venues where id = w.venue_id;
  return query select s.slot_at from available_slots(w.venue_id, w.service_date, w.party_size) s
    where s.slot_at > now()
      and (w.shift_id is null or s.shift_id = w.shift_id)
      and (w.earliest is null or (s.slot_at at time zone tz)::time >= w.earliest)
      and (w.latest is null or (s.slot_at at time zone tz)::time <= w.latest)
    order by s.slot_at;
end $$;

-- Offer a table to one entry: marks it offered for p_hours and queues the message. Returns false when nothing fits.
create or replace function offer_waitlist(p_entry uuid, p_channels text[], p_hours integer default 2, p_force boolean default false) returns boolean language plpgsql as $$
declare w waitlist_entries%rowtype; c record;
begin
  select * into w from waitlist_entries where id = p_entry for update;
  if not found or w.status not in ('waiting','offered') then return false; end if;
  if not p_force and not exists (select 1 from waitlist_open_slots(p_entry)) then return false; end if;
  select * into c from contact_for(w.guest_id, p_channels);
  update waitlist_entries set status = 'offered', offered_at = now(), offer_expires_at = now() + make_interval(hours => p_hours), updated_at = now() where id = w.id;
  if c.channel is not null then
    insert into messages (org_id, venue_id, waitlist_id, guest_id, channel, template, locale, to_address)
    select w.org_id, w.venue_id, w.id, w.guest_id, c.channel, 'waitlist_offer', g.locale, c.to_address from guests g where g.id = w.guest_id
    on conflict do nothing;
  end if;
  return true;
end $$;

-- Called by the scheduled job: expire old entries, mark entries that booked, offer to the oldest waiting entries when a table is free.
-- At most 3 simultaneous open offers per day, so a single free table is not promised to the whole list.
create or replace function process_waitlist(p_channels text[] default array['email'], p_hours integer default 2) returns jsonb language plpgsql as $$
declare w record; offered integer := 0; expired integer := 0; booked integer := 0; n integer;
begin
  update waitlist_entries w2 set status = 'expired', updated_at = now()
   from venues v where v.id = w2.venue_id and w2.status in ('waiting','offered') and w2.service_date < (now() at time zone v.timezone)::date;
  get diagnostics n = row_count; expired := n;
  update waitlist_entries set status = 'expired', updated_at = now() where status = 'offered' and offer_expires_at < now();
  get diagnostics n = row_count; expired := expired + n;
  -- guest booked after the offer: an active booking on that local day for the same guest
  update waitlist_entries w2 set status = 'booked', reservation_id = r.id, updated_at = now()
    from reservations r, venues v
   where w2.status = 'offered' and r.guest_id = w2.guest_id and r.venue_id = w2.venue_id and v.id = w2.venue_id
     and r.status in ('pending','confirmed','seated') and r.created_at >= w2.offered_at
     and (r.start_at at time zone v.timezone)::date = w2.service_date;
  get diagnostics n = row_count; booked := n;
  for w in select e.id, e.venue_id, e.service_date from waitlist_entries e where e.status = 'waiting' order by e.created_at loop
    continue when (select count(*) from waitlist_entries x where x.venue_id = w.venue_id and x.service_date = w.service_date and x.status = 'offered') >= 3;
    if offer_waitlist(w.id, p_channels, p_hours) then offered := offered + 1; end if;
  end loop;
  return jsonb_build_object('offered', offered, 'expired', expired, 'booked', booked);
end $$;
