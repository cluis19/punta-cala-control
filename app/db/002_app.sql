-- Farito app layer on top of schema.sql (run after schema.sql and seed_punta_cala.sql).

-- Staff who sign in with a PIN on the venue's devices (screen S11). Service role only: no RLS policy on purpose.
create table if not exists staff_members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  role text not null check (role in ('owner','manager','host','staff')),
  pin_hash text not null,                          -- scrypt$salt$hash
  failed_attempts smallint not null default 0,
  locked_until timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists staff_members_org on staff_members (org_id);
alter table staff_members enable row level security;
drop trigger if exists staff_members_touch on staff_members;
create trigger staff_members_touch before update on staff_members for each row execute function set_updated_at();

-- Which days can be booked at all (drives the guest calendar and the staff "closed" labels).
create or replace function open_days(p_venue uuid, p_from date, p_to date)
returns table (day date, is_open boolean, schedule text) language sql stable as $$
  select d::date,
         exists (select 1 from service_shifts s
                  where s.venue_id = p_venue and s.is_active
                    and s.schedule_id = schedule_for(p_venue, d::date)
                    and extract(dow from d)::smallint = any (s.weekdays))
         and not exists (select 1 from venue_closures c
                          where c.venue_id = p_venue and c.zone_id is null and c.shift_id is null
                            and d::date between c.date_from and c.date_to),
         (select vs.name from venue_schedules vs where vs.id = schedule_for(p_venue, d::date))
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
$$;

-- Guest cancels with the manage link. Refuses inside the venue's cut-off.
create or replace function cancel_by_token(p_token text, p_reason text default null)
returns text language plpgsql as $$
declare r reservations%rowtype; v venues%rowtype;
begin
  select * into r from reservations where public_token = p_token for update;
  if not found then return 'not_found'; end if;
  if r.status in ('cancelled','completed','no_show') then return 'already_closed'; end if;
  select * into v from venues where id = r.venue_id;
  if r.start_at - make_interval(hours => v.cancel_cutoff_hours) < now() then return 'too_late'; end if;
  update reservations set status = 'cancelled', cancelled_at = now(), cancel_reason = coalesce(p_reason, 'guest'),
         needs_followup = false where id = r.id;
  return 'ok';
end $$;

-- Queue the 24 h reminder for confirmed bookings that have an email. Safe to call every few minutes.
create or replace function queue_reminders() returns integer language plpgsql as $$
declare n integer;
begin
  insert into messages (org_id, venue_id, reservation_id, guest_id, channel, template, locale, to_address, scheduled_for)
  select r.org_id, r.venue_id, r.id, r.guest_id, 'email', 'reminder_24h', g.locale, g.email::text, now()
    from reservations r join guests g on g.id = r.guest_id
   where r.status = 'confirmed' and g.email is not null and g.anonymized_at is null
     and r.start_at between now() and now() + interval '24 hours'
     and r.start_at - r.created_at > interval '25 hours'      -- booked within the last day: the confirmation is enough
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Data retention: anonymise guests who have not booked for p_months months (and have nothing upcoming). Called by /api/jobs/tick.
create or replace function purge_old_guests(p_months integer) returns integer language plpgsql as $$
declare n integer := 0; g record;
begin
  for g in select id from guests gs
            where gs.anonymized_at is null and gs.created_at < now() - make_interval(months => p_months)
              and not exists (select 1 from reservations r where r.guest_id = gs.id and r.start_at > now() - make_interval(months => p_months))
  loop
    perform anonymize_guest(g.id); n := n + 1;
  end loop;
  return n;
end $$;
