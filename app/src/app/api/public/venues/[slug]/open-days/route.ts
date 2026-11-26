import { getOpenDays, getVenueBySlug } from '@/lib/repo';
import { isDate, json } from '@/lib/api';
import { addDays } from '@/lib/time';

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params; const u = new URL(req.url);
  const from = u.searchParams.get('from'), to = u.searchParams.get('to');
  if (!isDate(from) || !isDate(to) || to < from || to > addDays(from, 62)) return json({ error: 'bad_range' }, 400);
  const v = await getVenueBySlug(slug); if (!v) return json({ error: 'not_found' }, 404);
  return json({ days: await getOpenDays(v.id, from, to) });
}
