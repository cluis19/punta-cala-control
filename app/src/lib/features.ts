import { one, query } from './db';

// Data layer for statistics, waiting list and digital menu. Rules for the waiting list live in SQL (004_features.sql).

// ---------------------------------------------------------------- statistics
export type Stats = {
  from: string; to: string;
  totals: { bookings: number; covers: number; attended: number; attended_covers: number; no_show: number; no_show_covers: number; cancelled: number; cancelled_covers: number; upcoming: number; unresolved: number; requests: number };
  by_weekday: { dow: number; bookings: number; covers: number; no_show: number; closed: number }[];
  by_shift: { shift_name: string; bookings: number; covers: number; no_show: number; closed: number }[];
  by_source: { source: string; bookings: number; no_show: number; cancelled: number; closed: number }[];
  by_party: { label: string; bookings: number; no_show: number; closed: number }[];
  by_lead: { label: string; bookings: number; no_show: number; closed: number }[];
  daily: { d: string; bookings: number; covers: number; no_show: number }[];
  repeat_no_show: { guest_id: string; name: string; phone: string | null; email: string | null; no_shows: number; no_shows_total: number; visits: number; last_at: string }[];
};
export async function getStats(venueId: string, from: string, to: string): Promise<Stats | null> {
  return (await one<{ s: Stats | null }>('select reservation_stats($1::uuid, $2::date, $3::date) as s', [venueId, from, to]))?.s ?? null;
}

export type CsvRow = { date: string; time: string; party_size: number; status: string; source: string; shift: string; name: string; phone: string | null; email: string | null; lead_days: number; notes: string | null };
export const reservationsForCsv = (venueId: string, tz: string, from: string, to: string) => query<CsvRow>(
  `select to_char(r.start_at at time zone $2, 'YYYY-MM-DD') as date, to_char(r.start_at at time zone $2, 'HH24:MI') as time, r.party_size, r.status, r.source,
          coalesce(sh.name, '') as shift, coalesce(r.guest_name, g.name) as name, g.phone, g.email::text as email,
          greatest(0, floor(extract(epoch from (r.start_at - r.created_at)) / 86400))::int as lead_days, r.notes
     from reservations r join guests g on g.id = r.guest_id left join service_shifts sh on sh.id = r.shift_id
    where r.venue_id = $1 and (r.start_at at time zone $2)::date between $3::date and $4::date
    order by r.start_at limit 20000`, [venueId, tz, from, to]);

// ---------------------------------------------------------------- waiting list
export type WaitRow = {
  id: string; service_date: string; party_size: number; earliest: string | null; latest: string | null; status: string; guest_name: string | null;
  phone: string | null; email: string | null; notes: string | null; offer_expires_at: string | null; created_at: string; open_slots: number;
};
export const listWaitlist = (venueId: string) => query<WaitRow>(
  `select w.id, to_char(w.service_date, 'YYYY-MM-DD') as service_date, w.party_size, to_char(w.earliest, 'HH24:MI') as earliest, to_char(w.latest, 'HH24:MI') as latest,
          w.status, coalesce(w.guest_name, g.name) as guest_name, g.phone, g.email::text as email, w.notes, w.offer_expires_at, w.created_at,
          case when w.status in ('waiting','offered') then (select count(*)::int from waitlist_open_slots(w.id)) else 0 end as open_slots
     from waitlist_entries w join guests g on g.id = w.guest_id join venues v on v.id = w.venue_id
    where w.venue_id = $1 and (w.status in ('waiting','offered') or w.updated_at > now() - interval '2 days')
      and w.service_date >= (now() at time zone v.timezone)::date - 1
    order by (w.status in ('waiting','offered')) desc, w.service_date, w.created_at limit 200`, [venueId]);

export const joinWaitlist = (a: { venueId: string; date: string; party: number; earliest: string | null; latest: string | null; name: string; email: string | null; phone: string | null; locale: string; consent: boolean; notes: string | null }) =>
  one<{ id: string }>('select join_waitlist($1::uuid, $2::date, $3::smallint, null, $4::time, $5::time, $6, $7::citext, $8, $9, $10::boolean, $11) as id',
    [a.venueId, a.date, a.party, a.earliest, a.latest, a.name, a.email, a.phone, a.locale, a.consent, a.notes]);

// ---------------------------------------------------------------- digital menu
export const ALLERGENS = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'] as const;
export const DIETARY = ['vegetarian', 'vegan', 'halal', 'gluten_free'] as const;
export type L10n = Record<string, string>;
export type MenuItem = { id: string; category_id: string; name: L10n; description: L10n; price_cents: number; allergens: string[]; dietary: string[]; is_available: boolean; sort: number };
export type MenuCategory = { id: string; name: L10n; sort: number; items: MenuItem[] };

export async function ensureMenu(orgId: string, venueId: string): Promise<string> {
  const m = await one<{ id: string }>('select id from menus where venue_id = $1 order by sort, created_at limit 1', [venueId]);
  if (m) return m.id;
  return (await one<{ id: string }>(`insert into menus (org_id, venue_id, name) values ($1, $2, '{"es":"Carta","en":"Menu","fr":"Carte","de":"Speisekarte"}') returning id`, [orgId, venueId]))!.id;
}

export async function getMenu(venueId: string): Promise<MenuCategory[]> {
  const rows = await query<MenuItem & { cat_name: L10n; cat_sort: number }>(
    `select c.id as category_id, c.name as cat_name, c.sort as cat_sort, i.id, i.name, i.description, i.price_cents, i.allergens, i.dietary, i.is_available, i.sort
       from menu_categories c join menus m on m.id = c.menu_id and m.venue_id = $1 and m.is_active
       left join menu_items i on i.category_id = c.id
      order by c.sort, c.created_at, i.sort, i.created_at`, [venueId]);
  const out: MenuCategory[] = []; const by = new Map<string, MenuCategory>();
  for (const r of rows) {
    let c = by.get(r.category_id); if (!c) { c = { id: r.category_id, name: r.cat_name, sort: r.cat_sort, items: [] }; by.set(r.category_id, c); out.push(c); }
    if (r.id) c.items.push({ id: r.id, category_id: r.category_id, name: r.name, description: r.description, price_cents: r.price_cents, allergens: r.allergens, dietary: r.dietary, is_available: r.is_available, sort: r.sort });
  }
  return out;
}

export async function createCategory(orgId: string, venueId: string, name: L10n): Promise<string> {
  const menu = await ensureMenu(orgId, venueId);
  return (await one<{ id: string }>(`insert into menu_categories (org_id, menu_id, name, sort) values ($1, $2, $3, coalesce((select max(sort) + 1 from menu_categories where menu_id = $2), 0)) returning id`, [orgId, menu, JSON.stringify(name)]))!.id;
}
export const updateCategory = (venueId: string, id: string, name: L10n) => one<{ id: string }>(
  `update menu_categories c set name = $3, updated_at = now() from menus m where c.id = $2 and m.id = c.menu_id and m.venue_id = $1 returning c.id`, [venueId, id, JSON.stringify(name)]);
export const deleteCategory = (venueId: string, id: string) => one<{ id: string }>(
  `delete from menu_categories c using menus m where c.id = $2 and m.id = c.menu_id and m.venue_id = $1 returning c.id`, [venueId, id]);

export async function createItem(orgId: string, venueId: string, categoryId: string, it: Omit<MenuItem, 'id' | 'category_id' | 'sort'>): Promise<string | null> {
  const ok = await one('select 1 as x from menu_categories c join menus m on m.id = c.menu_id where c.id = $1 and m.venue_id = $2', [categoryId, venueId]); if (!ok) return null;
  return (await one<{ id: string }>(
    `insert into menu_items (org_id, category_id, name, description, price_cents, allergens, dietary, is_available, sort)
     values ($1, $2, $3, $4, $5, $6, $7, $8, coalesce((select max(sort) + 1 from menu_items where category_id = $2), 0)) returning id`,
    [orgId, categoryId, JSON.stringify(it.name), JSON.stringify(it.description), it.price_cents, it.allergens, it.dietary, it.is_available]))!.id;
}
export const updateItem = (venueId: string, id: string, it: Omit<MenuItem, 'id' | 'category_id' | 'sort'>) => one<{ id: string }>(
  `update menu_items i set name = $3, description = $4, price_cents = $5, allergens = $6, dietary = $7, is_available = $8, updated_at = now()
     from menu_categories c, menus m where i.id = $2 and c.id = i.category_id and m.id = c.menu_id and m.venue_id = $1 returning i.id`,
  [venueId, id, JSON.stringify(it.name), JSON.stringify(it.description), it.price_cents, it.allergens, it.dietary, it.is_available]);
export const setItemAvailable = (venueId: string, id: string, available: boolean) => one<{ id: string }>(
  `update menu_items i set is_available = $3, updated_at = now() from menu_categories c, menus m where i.id = $2 and c.id = i.category_id and m.id = c.menu_id and m.venue_id = $1 returning i.id`, [venueId, id, available]);
export const deleteItem = (venueId: string, id: string) => one<{ id: string }>(
  `delete from menu_items i using menu_categories c, menus m where i.id = $2 and c.id = i.category_id and m.id = c.menu_id and m.venue_id = $1 returning i.id`, [venueId, id]);

/** Swap an item or category with its neighbour (dir -1 up, +1 down). */
export async function moveRow(kind: 'item' | 'category', venueId: string, id: string, dir: -1 | 1): Promise<boolean> {
  const t = kind === 'item' ? 'menu_items' : 'menu_categories';
  const scope = kind === 'item'
    ? `x.category_id = (select category_id from menu_items where id = $2) and exists (select 1 from menu_categories c join menus m on m.id = c.menu_id where c.id = x.category_id and m.venue_id = $1)`
    : `x.menu_id = (select menu_id from menu_categories where id = $2) and exists (select 1 from menus m where m.id = x.menu_id and m.venue_id = $1)`;
  const rows = await query<{ id: string; sort: number }>(`select x.id, row_number() over (order by x.sort, x.created_at) as sort from ${t} x where ${scope}`, [venueId, id]);
  const i = rows.findIndex(r => r.id === id); const j = i + dir; if (i < 0 || j < 0 || j >= rows.length) return false;
  // renumber the whole list 1..n with the two swapped, so equal sort values can never leave the order ambiguous
  const order = rows.map(r => r.id); [order[i], order[j]] = [order[j], order[i]];
  await query(`update ${t} x set sort = o.n from (select unnest($1::uuid[]) as id, generate_series(1, $2::int) as n) o where x.id = o.id`, [order, order.length]);
  return true;
}
