import { one, query, tx } from './db';

// Data layer. The booking rules live in SQL (create_reservation, available_slots, pick_tables, block_tables,
// closure_conflicts, open_dates, assign_tables, cancel_by_token); this file only calls them and shapes the results.

export type Venue = {
  id: string; org_id: string; name: string; slug: string; timezone: string; currency: string; default_locale: string; locales: string[];
  party_size_min: number; party_size_max: number; large_party_over: number; slot_interval_min: number; default_duration_min: number;
  min_notice_min: number; horizon_days: number; cancel_cutoff_hours: number; phone: string | null; address: Record<string, string>; status: string;
};

export async function getVenueBySlug(slug: string): Promise<Venue | null> {
  return one<Venue>(`select id, org_id, name, slug::text as slug, timezone, currency, default_locale, locales, party_size_min, party_size_max,
      large_party_over, slot_interval_min, default_duration_min, min_notice_min, horizon_days, cancel_cutoff_hours, phone, address, status
    from venues where slug = $1 and status <> 'archived'`, [slug]);
}
export async function getVenueById(id: string, org: string): Promise<Venue | null> {
  return one<Venue>(`select id, org_id, name, slug::text as slug, timezone, currency, default_locale, locales, party_size_min, party_size_max,
      large_party_over, slot_interval_min, default_duration_min, min_notice_min, horizon_days, cancel_cutoff_hours, phone, address, status
    from venues where id = $1 and org_id = $2`, [id, org]);
}
export async function getStaffVenue(org: string): Promise<Venue | null> {
  return one<Venue>(`select id, org_id, name, slug::text as slug, timezone, currency, default_locale, locales, party_size_min, party_size_max,
      large_party_over, slot_interval_min, default_duration_min, min_notice_min, horizon_days, cancel_cutoff_hours, phone, address, status
    from venues where org_id = $1 and status <> 'archived' order by created_at limit 1`, [org]);
}

export const getZones = (venueId: string) => query<{ id: string; name: string; sort: number }>('select id, name, sort from zones where venue_id = $1 order by sort', [venueId]);

export const getOpenDays = (venueId: string, from: string, to: string) =>
  query<{ day: string; is_open: boolean; schedule: string | null }>(`select to_char(day,'YYYY-MM-DD') as day, is_open, schedule from open_days($1, $2::date, $3::date)`, [venueId, from, to]);

export const getSlots = (venueId: string, date: string, party: number, zoneId: string | null) =>
  query<{ slot_at: string; shift_id: string; shift_name: string }>(
    `select s.slot_at, s.shift_id, sh.name as shift_name from available_slots($1, $2::date, $3::smallint, $4::uuid) s
       join service_shifts sh on sh.id = s.shift_id order by s.slot_at`, [venueId, date, party, zoneId]);

// ---------------------------------------------------------------- booking
export type NewReservation = {
  venueId: string; startAt: string; party: number; name: string; email: string | null; phone: string | null; locale: string;
  notes: string | null; source: 'web' | 'widget' | 'staff' | 'phone' | 'walkin'; idempotencyKey: string | null; createdBy: string | null;
  consent: boolean; zoneId: string | null; staffNotes: string | null; tables: string[] | null;
};
export async function createReservation(r: NewReservation): Promise<string> {
  const row = await one<{ id: string }>(
    `select create_reservation($1::uuid, $2::timestamptz, $3::smallint, $4, $5::citext, $6, $7, $8, $9, $10, $11::uuid, $12::boolean, $13::uuid, $14, $15::uuid[]) as id`,
    [r.venueId, r.startAt, r.party, r.name, r.email, r.phone, r.locale, r.notes, r.source, r.idempotencyKey, r.createdBy, r.consent, r.zoneId, r.staffNotes, r.tables]);
  return row!.id;
}

export type ReservationView = {
  id: string; public_token: string; status: string; start_at: string; end_at: string; party_size: number; notes: string | null;
  needs_followup: boolean; venue_name: string; timezone: string; cancel_cutoff_hours: number; guest_name: string; guest_locale: string;
  tables: string[] | null; zones: string[] | null;
};
export const getReservationByToken = (token: string) => one<ReservationView>(
  `select r.id, r.public_token, r.status, r.start_at, r.end_at, r.party_size, r.notes, r.needs_followup, v.name as venue_name, v.timezone, v.cancel_cutoff_hours,
          g.name as guest_name, g.locale as guest_locale,
          (select array_agg(t.name order by t.name) from reservation_tables rt join tables t on t.id = rt.table_id where rt.reservation_id = r.id) as tables,
          (select array_agg(distinct z.name) from reservation_tables rt join tables t on t.id = rt.table_id join zones z on z.id = t.zone_id where rt.reservation_id = r.id) as zones
     from reservations r join venues v on v.id = r.venue_id join guests g on g.id = r.guest_id where r.public_token = $1`, [token]);

export async function cancelByToken(token: string): Promise<string> {
  return (await one<{ r: string }>('select cancel_by_token($1) as r', [token]))!.r;
}

// ---------------------------------------------------------------- staff: agenda
export type AgendaRow = {
  id: string; start_at: string; end_at: string; party_size: number; status: string; source: string; notes: string | null; staff_notes: string | null;
  needs_followup: boolean; followup_due_at: string | null; guest_name: string; guest_phone: string | null; guest_email: string | null; guest_allergies: string[];
  guest_visits: number; tables: string[] | null; zones: string[] | null;
};
export const dayAgenda = (venueId: string, date: string) => query<AgendaRow>(
  `select r.id, r.start_at, r.end_at, r.party_size, r.status, r.source, r.notes, r.staff_notes, r.needs_followup, r.followup_due_at,
          coalesce(r.guest_name, g.name) as guest_name, g.phone as guest_phone, g.email::text as guest_email, g.allergies as guest_allergies,
          (select count(*)::int from reservations x where x.guest_id = g.id and x.status in ('seated','completed')) as guest_visits,
          (select array_agg(t.name order by t.name) from reservation_tables rt join tables t on t.id = rt.table_id where rt.reservation_id = r.id) as tables,
          (select array_agg(distinct z.name) from reservation_tables rt join tables t on t.id = rt.table_id join zones z on z.id = t.zone_id where rt.reservation_id = r.id) as zones
     from reservations r join guests g on g.id = r.guest_id join venues v on v.id = r.venue_id
    where r.venue_id = $1 and (r.start_at at time zone v.timezone)::date = $2::date
    order by r.start_at, g.name`, [venueId, date]);

export const followups = (venueId: string) => query<AgendaRow>(
  `select r.id, r.start_at, r.end_at, r.party_size, r.status, r.source, r.notes, r.staff_notes, r.needs_followup, r.followup_due_at,
          coalesce(r.guest_name, g.name) as guest_name, g.phone as guest_phone, g.email::text as guest_email, g.allergies as guest_allergies, 0 as guest_visits, null::text[] as tables, null::text[] as zones
     from reservations r join guests g on g.id = r.guest_id
    where r.venue_id = $1 and r.needs_followup and r.status = 'pending' and r.start_at > now() - interval '1 day'
    order by r.followup_due_at nulls last, r.start_at`, [venueId]);

const ACTIONS: Record<string, { to: string; from: string[]; stamp?: string }> = {
  seat: { to: 'seated', from: ['confirmed'], stamp: 'seated_at = now()' },     // a pending request has no table yet: confirm it (assign tables) first
  unseat: { to: 'confirmed', from: ['seated'], stamp: 'seated_at = null' },
  complete: { to: 'completed', from: ['seated'] },
  no_show: { to: 'no_show', from: ['pending', 'confirmed'] },
  cancel: { to: 'cancelled', from: ['pending', 'confirmed', 'seated'], stamp: `cancelled_at = now(), cancel_reason = 'staff'` },
  confirm: { to: 'confirmed', from: ['pending'], stamp: 'confirmed_at = coalesce(confirmed_at, now())' },
};
export async function setStatus(id: string, venueId: string, action: string): Promise<'ok' | 'bad_action' | 'not_allowed' | 'not_found'> {
  const a = ACTIONS[action]; if (!a) return 'bad_action';
  const cur = await one<{ status: string }>('select status from reservations where id = $1 and venue_id = $2', [id, venueId]);
  if (!cur) return 'not_found'; if (!a.from.includes(cur.status)) return 'not_allowed';
  await query(`update reservations set status = $1${a.stamp ? ', ' + a.stamp : ''}, needs_followup = case when $1 in ('cancelled','no_show') then false else needs_followup end where id = $2`, [a.to, id]);
  return 'ok';
}
export const assignTables = (id: string, tables: string[], confirm: boolean) => query('select assign_tables($1::uuid, $2::uuid[], $3::boolean)', [id, tables, confirm]);
export const updateNotes = (id: string, venueId: string, notes: string | null, staffNotes: string | null) =>
  query('update reservations set notes = $3, staff_notes = $4 where id = $1 and venue_id = $2', [id, venueId, notes, staffNotes]);

// ---------------------------------------------------------------- staff: plan
export type PlanTable = {
  id: string; name: string; zone: string; zone_id: string; area: string | null; seats: number; x: number; y: number; w: number; h: number; grp: string;
  status: 'free' | 'reserved' | 'seated' | 'pending' | 'blocked'; who: string | null; reservation_id: string | null; block_id: string | null; block_reason: string | null;
};
export async function planData(venueId: string, atIso: string) {
  const tables = await query<PlanTable>(
    `select t.id, t.name, z.name as zone, z.id as zone_id, t.area, t.seats_max as seats, t.x, t.y, t.w, t.h, split_part(t.name, '-', 1) as grp,
            case when b.id is not null then 'blocked' when r.status = 'seated' then 'seated' when r.status = 'pending' then 'pending' when r.id is not null then 'reserved' else 'free' end as status,
            case when r.id is not null then coalesce(r.guest_name, g.name) || ' · ' || r.party_size else null end as who, r.id as reservation_id, b.id as block_id, b.reason as block_reason
       from tables t join zones z on z.id = t.zone_id
       left join lateral (select r2.* from reservation_tables rt join reservations r2 on r2.id = rt.reservation_id where rt.table_id = t.id and rt.active and rt.during @> $2::timestamptz limit 1) r on true
       left join guests g on g.id = r.guest_id
       left join lateral (select b2.id, b2.reason from table_blocks b2 where b2.table_id = t.id and b2.during @> $2::timestamptz limit 1) b on true
      where t.venue_id = $1 and t.is_active order by z.sort, t.name`, [venueId, atIso]);
  const combos = await query<{ name: string; seats_min: number; seats_max: number }>(
    `select name, seats_min, seats_max from table_combos where venue_id = $1 and is_active and name !~ ' '`, [venueId]);
  const closedZones = await query<{ zone_id: string; reason: string | null }>(
    `select c.zone_id, c.reason from venue_closures c join venues v on v.id = c.venue_id
      where c.venue_id = $1 and c.zone_id is not null and (($2::timestamptz at time zone v.timezone)::date) between c.date_from and c.date_to
        and (c.shift_id is null or c.shift_id = (venue_shift_for(v.id, $2::timestamptz at time zone v.timezone)).id)`, [venueId, atIso]);
  return { tables, combos, closedZones };
}

// ---------------------------------------------------------------- staff: exceptions (open / close / block)
export const listClosures = (venueId: string) => query<{ id: string; date_from: string; date_to: string; reason: string | null; zone: string | null; shift: string | null }>(
  `select c.id, to_char(c.date_from,'YYYY-MM-DD') as date_from, to_char(c.date_to,'YYYY-MM-DD') as date_to, c.reason, z.name as zone, s.name as shift
     from venue_closures c left join zones z on z.id = c.zone_id left join service_shifts s on s.id = c.shift_id
    where c.venue_id = $1 and c.date_to >= current_date - 1 order by c.date_from`, [venueId]);

export const listOpenings = (venueId: string) => query<{ id: string; name: string; date_from: string; date_to: string; shifts: string }>(
  `select vs.id, vs.name, to_char(vs.from_date,'YYYY-MM-DD') as date_from, to_char(vs.to_date,'YYYY-MM-DD') as date_to,
          coalesce((select string_agg(s.name || ' ' || to_char(s.first_seating,'HH24:MI') || '–' || to_char(s.last_seating,'HH24:MI'), ', ' order by s.first_seating) from service_shifts s where s.schedule_id = vs.id), '') as shifts
     from venue_schedules vs where vs.venue_id = $1 and vs.priority >= 100 and not vs.recurring_yearly and vs.to_date >= current_date - 1 order by vs.from_date`, [venueId]);

export const listBlocks = (venueId: string) => query<{ id: string; table_name: string; zone: string; from_at: string; to_at: string; reason: string | null }>(
  `select b.id, t.name as table_name, z.name as zone, lower(b.during) as from_at, upper(b.during) as to_at, b.reason
     from table_blocks b join tables t on t.id = b.table_id join zones z on z.id = t.zone_id
    where b.venue_id = $1 and upper(b.during) > now() order by lower(b.during), t.name`, [venueId]);

export const closureConflicts = (venueId: string, from: string, to: string, zoneId: string | null, shiftId: string | null) =>
  query<{ reservation_id: string; start_at: string; party_size: number; guest_name: string; status: string; tables: string[] | null }>(
    'select * from closure_conflicts($1::uuid, $2::date, $3::date, $4::uuid, $5::uuid)', [venueId, from, to, zoneId, shiftId]);

export async function createClosure(org: string, venueId: string, from: string, to: string, zoneId: string | null, shiftId: string | null, reason: string | null) {
  return one<{ id: string }>(`insert into venue_closures (org_id, venue_id, date_from, date_to, zone_id, shift_id, reason) values ($1,$2,$3::date,$4::date,$5::uuid,$6::uuid,$7) returning id`,
    [org, venueId, from, to, zoneId, shiftId, reason]);
}
export const deleteClosure = (id: string, venueId: string) => query('delete from venue_closures where id = $1 and venue_id = $2', [id, venueId]);

export const getShifts = (venueId: string) => query<{ id: string; name: string; schedule: string; weekdays: number[]; first_seating: string; last_seating: string }>(
  `select s.id, s.name, vs.name as schedule, s.weekdays, to_char(s.first_seating,'HH24:MI') as first_seating, to_char(s.last_seating,'HH24:MI') as last_seating
     from service_shifts s join venue_schedules vs on vs.id = s.schedule_id where s.venue_id = $1 and vs.priority < 100 order by vs.priority, s.first_seating`, [venueId]);

export const openDates = (venueId: string, name: string, from: string, to: string, shifts: unknown[]) =>
  one<{ id: string }>('select open_dates($1::uuid, $2, $3::date, $4::date, $5::jsonb) as id', [venueId, name, from, to, JSON.stringify(shifts)]);
export const deleteOpening = (id: string, venueId: string) =>
  query('delete from venue_schedules where id = $1 and venue_id = $2 and priority >= 100 and not recurring_yearly', [id, venueId]);

export const blockTables = (venueId: string, tables: string[], from: string, to: string, reason: string | null, by: string | null, force: boolean) =>
  one<{ n: number }>('select block_tables($1::uuid, $2::uuid[], $3::timestamptz, $4::timestamptz, $5, $6::uuid, $7::boolean) as n', [venueId, tables, from, to, reason, by, force]);
export const blockConflicts = (venueId: string, tables: string[], from: string, to: string) =>
  query<{ reservation_id: string; start_at: string; party_size: number; guest_name: string; status: string; tables: string[] }>(
    `select r.id as reservation_id, r.start_at, r.party_size, coalesce(r.guest_name, g.name) as guest_name, r.status, array_agg(distinct t.name order by t.name) as tables
       from reservation_tables rt join reservations r on r.id = rt.reservation_id join guests g on g.id = r.guest_id join tables t on t.id = rt.table_id
      where rt.active and r.venue_id = $1 and rt.table_id = any($2::uuid[]) and rt.during && tstzrange($3::timestamptz, $4::timestamptz, '[)')
      group by r.id, g.name, r.guest_name order by r.start_at`, [venueId, tables, from, to]);
export const deleteBlock = (id: string, venueId: string) => query('delete from table_blocks where id = $1 and venue_id = $2', [id, venueId]);

// ---------------------------------------------------------------- staff list for the PIN screen (names only)
export const staffNames = (org: string) => query<{ id: string; name: string }>('select id, name from staff_members where org_id = $1 and is_active order by created_at', [org]);
export const staffOrgForSlug = async (slug: string) => (await one<{ org_id: string; id: string }>('select org_id, id from venues where slug = $1', [slug]));

export const settings = async (venueId: string) => ({
  zones: await query<{ name: string; tables: number; seats: number }>(`select z.name, count(t.id)::int as tables, coalesce(sum(t.seats_max),0)::int as seats from zones z left join tables t on t.zone_id = z.id where z.venue_id = $1 group by z.id order by z.sort`, [venueId]),
  combos: await query<{ name: string; seats_min: number; seats_max: number }>(`select name, seats_min, seats_max from table_combos where venue_id = $1 order by name`, [venueId]),
  shifts: await getShifts(venueId),
});

export { tx };
