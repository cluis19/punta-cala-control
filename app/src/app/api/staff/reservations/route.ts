import { createReservation } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { body, clean, cleanMultiline, isIso, isUuid, json, normalizePhone, sqlError, staffCtx, validEmail } from '@/lib/api';
import { queueBookingEmail } from '@/lib/email';
import { normalizeLocale } from '@/lib/i18n';

// Staff booking (phone, walk-in): any minute inside the service window, optional exact tables, guest comments + internal notes.
export async function POST(req: Request) {
  const c = await staffCtx(req, 'host', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const b = await body(req); if (!b) return json({ error: 'bad_request' }, 400);
  const name = clean(b.name, 80); const email = b.email ? validEmail(b.email) : null; const phone = b.phone ? normalizePhone(b.phone) : null; const party = Number(b.party);
  if (!name) return json({ error: 'name' }, 422);
  if ((b.email && !email) || (b.phone && !phone)) return json({ error: 'contact' }, 422);
  if (!Number.isInteger(party) || party < 1 || party > c.venue.party_size_max) return json({ error: 'party_size_out_of_range' }, 422);
  if (!isIso(b.startAt)) return json({ error: 'bad_request' }, 400);
  const tables = Array.isArray(b.tables) && b.tables.length ? b.tables : null;
  if (tables && (!tables.every(isUuid) || tables.length > 12)) return json({ error: 'bad_request' }, 400);
  const source = ['phone', 'walkin', 'staff'].includes(String(b.source)) ? (b.source as 'phone' | 'walkin' | 'staff') : 'staff';
  try {
    const id = await createReservation({
      venueId: c.venue.id, startAt: new Date(b.startAt as string).toISOString(), party, name, email, phone, locale: normalizeLocale(String(b.locale ?? 'es')),
      notes: cleanMultiline(b.notes, 500), source, idempotencyKey: typeof b.idempotencyKey === 'string' ? b.idempotencyKey.slice(0, 80) : null, createdBy: null,
      consent: false, zoneId: isUuid(b.zoneId) ? b.zoneId : null, staffNotes: cleanMultiline(b.staffNotes, 500), tables: tables as string[] | null,
    });
    if (email || (phone && source !== 'walkin')) queueBookingEmail(id).catch(e => console.error('email queue failed', e));
    return json({ id }, 201);
  } catch (e) { return sqlError(e) ?? (console.error(e), json({ error: 'server' }, 500)); }
}
