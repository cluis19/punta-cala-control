import { openDates } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { body, clean, isDate, json, sqlError, staffCtx } from '@/lib/api';

// Open dates that are normally closed (or replace the hours for a range). Owner/manager only.
export async function POST(req: Request) {
  const c = await staffCtx(req, 'manager', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const b = await body(req);
  if (!b || !isDate(b.from) || !isDate(b.to) || b.to < b.from || !Array.isArray(b.shifts) || !b.shifts.length || b.shifts.length > 4) return json({ error: 'bad_request' }, 400);
  const shifts: { name: string; weekdays: number[]; first: string; last: string }[] = [];
  for (const s of b.shifts as Record<string, unknown>[]) {
    const name = clean(s.name, 40); const wd = s.weekdays;
    if (!name || !Array.isArray(wd) || !wd.length || !wd.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) return json({ error: 'bad_request' }, 400);
    if (typeof s.first !== 'string' || typeof s.last !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.first) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.last) || s.last < s.first) return json({ error: 'bad_request' }, 400);
    shifts.push({ name, weekdays: wd as number[], first: s.first, last: s.last });
  }
  try { const r = await openDates(c.venue.id, clean(b.name, 80) || 'Apertura especial', b.from, b.to, shifts); return json({ id: r?.id }, 201); }
  catch (e) { return sqlError(e) ?? (console.error(e), json({ error: 'server' }, 500)); }
}
