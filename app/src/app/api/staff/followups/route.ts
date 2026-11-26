import { followups } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { json, staffCtx } from '@/lib/api';

export async function GET(req: Request) {
  const c = await staffCtx(req, 'staff', false); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  return json({ rows: await followups(c.venue.id), timezone: c.venue.timezone });
}
