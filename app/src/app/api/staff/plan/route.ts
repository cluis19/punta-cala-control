import { planData } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { isIso, json, staffCtx } from '@/lib/api';

export async function GET(req: Request) {
  const c = await staffCtx(req, 'staff', false); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const at = new URL(req.url).searchParams.get('at'); const iso = at && isIso(at) ? new Date(at).toISOString() : new Date().toISOString();
  return json({ at: iso, timezone: c.venue.timezone, ...(await planData(c.venue.id, iso)) });
}
