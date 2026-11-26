import { closureConflicts } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { body, isDate, isUuid, json, staffCtx } from '@/lib/api';

// Which bookings would a closure affect? Called before saving so the host sees "3 reservas afectadas".
export async function POST(req: Request) {
  const c = await staffCtx(req, 'host', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const b = await body(req); if (!b || !isDate(b.from) || !isDate(b.to) || b.to < b.from) return json({ error: 'bad_request' }, 400);
  const rows = await closureConflicts(c.venue.id, b.from, b.to, isUuid(b.zoneId) ? b.zoneId : null, isUuid(b.shiftId) ? b.shiftId : null);
  return json({ rows });
}
