import { getShifts, getZones, listBlocks, listClosures, listOpenings } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { json, staffCtx } from '@/lib/api';

// Everything the "Gestión" screen lists: closures, one-off openings, table blocks, plus zones and shifts for the forms.
export async function GET(req: Request) {
  const c = await staffCtx(req, 'staff', false); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const [closures, openings, blocks, zones, shifts] = await Promise.all([
    listClosures(c.venue.id), listOpenings(c.venue.id), listBlocks(c.venue.id), getZones(c.venue.id), getShifts(c.venue.id)]);
  return json({ closures, openings, blocks, zones, shifts, timezone: c.venue.timezone, role: c.s.role });
}
