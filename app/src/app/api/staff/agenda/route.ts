import { dayAgenda, getOpenDays, followups } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { isDate, json, staffCtx } from '@/lib/api';
import { todayIn } from '@/lib/time';

export async function GET(req: Request) {
  const c = await staffCtx(req, 'staff', false); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const q = new URL(req.url).searchParams.get('date'); const date = q && isDate(q) ? q : todayIn(c.venue.timezone);
  const [rows, day, pending] = await Promise.all([dayAgenda(c.venue.id, date), getOpenDays(c.venue.id, date, date), followups(c.venue.id)]);
  const covers = rows.filter(r => ['pending', 'confirmed', 'seated', 'completed'].includes(r.status) && !r.needs_followup).reduce((a, r) => a + r.party_size, 0);
  return json({ date, timezone: c.venue.timezone, isOpen: day[0]?.is_open ?? false, schedule: day[0]?.schedule ?? null, covers, rows, followups: pending.length, role: c.s.role });
}
