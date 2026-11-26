import { getVenueBySlug } from '@/lib/repo';
import { joinWaitlist } from '@/lib/features';
import { body, clean, cleanMultiline, isDate, isTime, json, normalizePhone, sqlError, validEmail } from '@/lib/api';
import { clientIp, limited } from '@/lib/rate-limit';
import { normalizeLocale } from '@/lib/i18n';

// A guest asks to be told if a table frees up. No table is held; the scheduled job offers it by message (see process_waitlist).
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  if (limited('wl:' + clientIp(req), 6, 60_000)) return json({ error: 'rate_limited' }, 429);
  const { slug } = await ctx.params;
  const b = await body(req); if (!b) return json({ error: 'bad_request' }, 400);
  if (b.website) return json({ ok: true }, 200);                                       // honeypot
  const v = await getVenueBySlug(slug); if (!v) return json({ error: 'not_found' }, 404);
  if (v.status !== 'active') return json({ error: 'closed' }, 422);

  const name = clean(b.name, 80); const email = b.email ? validEmail(b.email) : null; const phone = b.phone ? normalizePhone(b.phone) : null; const party = Number(b.party);
  if (!name) return json({ error: 'name' }, 422);
  if ((b.email && !email) || (b.phone && !phone) || (!email && !phone)) return json({ error: 'contact' }, 422);
  if (!isDate(b.date) || !Number.isInteger(party)) return json({ error: 'bad_request' }, 400);
  const earliest = b.earliest ? (isTime(b.earliest) ? b.earliest : undefined) : null; const latest = b.latest ? (isTime(b.latest) ? b.latest : undefined) : null;
  if (earliest === undefined || latest === undefined) return json({ error: 'bad_request' }, 400);
  try {
    const r = await joinWaitlist({ venueId: v.id, date: b.date, party, earliest, latest, name, email, phone, locale: normalizeLocale(String(b.locale ?? v.default_locale)), consent: b.consent === true, notes: cleanMultiline(b.notes, 300) });
    return json({ ok: true, id: r?.id }, 201);
  } catch (e) {
    return sqlError(e) ?? (console.error(e), json({ error: 'server' }, 500));
  }
}
