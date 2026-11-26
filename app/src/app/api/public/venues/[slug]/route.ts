import { getVenueBySlug, getZones } from '@/lib/repo';
import { json } from '@/lib/api';

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const v = await getVenueBySlug(slug); if (!v) return json({ error: 'not_found' }, 404);
  return json({
    name: v.name, slug: v.slug, timezone: v.timezone, locales: v.locales, defaultLocale: v.default_locale,
    partyMin: v.party_size_min, partyMax: v.party_size_max, largePartyOver: v.large_party_over, horizonDays: v.horizon_days, phone: v.phone,
    zones: await getZones(v.id),
  });
}
