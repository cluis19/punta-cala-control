import { createReservation, getVenueBySlug } from '@/lib/repo';
import { body, clean, cleanMultiline, isIso, isUuid, json, normalizePhone, sqlError, validEmail } from '@/lib/api';
import { clientIp, limited } from '@/lib/rate-limit';
import { normalizeLocale } from '@/lib/i18n';
import { queueBookingEmail } from '@/lib/email';
import { query } from '@/lib/db';

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const ip = clientIp(req);
  if (limited('book:' + ip, 10, 60_000)) return json({ error: 'rate_limited' }, 429);
  const { slug } = await ctx.params;
  const b = await body(req); if (!b) return json({ error: 'bad_request' }, 400);
  if (b.website) return json({ ok: true }, 200);                                    // honeypot field: bots fill it, people never see it
  const v = await getVenueBySlug(slug); if (!v) return json({ error: 'not_found' }, 404);

  const name = clean(b.name, 80); const email = b.email ? validEmail(b.email) : null; const phone = b.phone ? normalizePhone(b.phone) : null;
  const party = Number(b.party);
  if (!name) return json({ error: 'name' }, 422);
  if ((b.email && !email) || (b.phone && !phone) || (!email && !phone)) return json({ error: 'contact' }, 422);
  if (!Number.isInteger(party) || party < v.party_size_min || party > v.party_size_max) return json({ error: 'party_size_out_of_range' }, 422);
  if (!isIso(b.startAt)) return json({ error: 'bad_request' }, 400);
  if (b.zoneId && !isUuid(b.zoneId)) return json({ error: 'bad_request' }, 400);
  const key = req.headers.get('idempotency-key'); if (key && key.length > 80) return json({ error: 'bad_request' }, 400);

  try {
    const id = await createReservation({
      venueId: v.id, startAt: new Date(b.startAt as string).toISOString(), party, name, email, phone, locale: normalizeLocale(String(b.locale ?? v.default_locale)),
      notes: cleanMultiline(b.notes, 500), source: 'web', idempotencyKey: key, createdBy: null, consent: b.consent === true,
      zoneId: (b.zoneId as string) || null, staffNotes: null, tables: null,
    });
    const r = (await query<{ public_token: string; status: string; needs_followup: boolean }>('select public_token, status, needs_followup from reservations where id = $1', [id]))[0];
    queueBookingEmail(id).catch(e => console.error('email queue failed', e));      // never block the guest on email
    return json({ token: r.public_token, status: r.status, request: r.needs_followup }, 201);
  } catch (e) {
    return sqlError(e) ?? (console.error(e), json({ error: 'server' }, 500));
  }
}
