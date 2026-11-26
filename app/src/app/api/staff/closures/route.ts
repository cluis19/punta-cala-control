import { createClosure } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { body, clean, isDate, isUuid, json, staffCtx } from '@/lib/api';

// Close a day or range: the whole venue, one shift, or one zone. Never cancels bookings by itself.
export async function POST(req: Request) {
  const c = await staffCtx(req, 'host', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const b = await body(req); if (!b || !isDate(b.from) || !isDate(b.to) || b.to < b.from) return json({ error: 'bad_request' }, 400);
  if ((b.zoneId && !isUuid(b.zoneId)) || (b.shiftId && !isUuid(b.shiftId))) return json({ error: 'bad_request' }, 400);
  const r = await createClosure(c.venue.org_id, c.venue.id, b.from, b.to, (b.zoneId as string) || null, (b.shiftId as string) || null, clean(b.reason, 120));
  return json({ id: r?.id }, 201);
}
