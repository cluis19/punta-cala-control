import { getSlots, getVenueBySlug } from '@/lib/repo';
import { isDate, isUuid, json, sqlError } from '@/lib/api';
import { clientIp, limited } from '@/lib/rate-limit';

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  if (limited('slots:' + clientIp(req), 120, 60_000)) return json({ error: 'rate_limited' }, 429);
  const { slug } = await ctx.params; const u = new URL(req.url);
  const date = u.searchParams.get('date'); const party = Number(u.searchParams.get('party')); const zone = u.searchParams.get('zone');
  if (!isDate(date) || !Number.isInteger(party) || party < 1 || party > 200 || (zone && !isUuid(zone))) return json({ error: 'bad_request' }, 400);
  const v = await getVenueBySlug(slug); if (!v) return json({ error: 'not_found' }, 404);
  if (party > v.party_size_max) return json({ error: 'party_size_out_of_range' }, 422);
  try { return json({ slots: await getSlots(v.id, date, party, zone || null), large: party > v.large_party_over }); }
  catch (e) { return sqlError(e) ?? json({ error: 'server' }, 500); }
}
