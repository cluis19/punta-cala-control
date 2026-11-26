import { staffNames, staffOrgForSlug } from '@/lib/repo';
import { json } from '@/lib/api';
import { clientIp, limited } from '@/lib/rate-limit';

// First names only, so the shared tablet can show "who are you?" before the PIN pad.
export async function GET(req: Request) {
  if (limited('staff-list:' + clientIp(req), 30, 60_000)) return json({ error: 'rate_limited' }, 429);
  const v = await staffOrgForSlug(process.env.DEFAULT_VENUE_SLUG || 'punta-cala'); if (!v) return json({ staff: [] });
  return json({ staff: await staffNames(v.org_id) });
}
