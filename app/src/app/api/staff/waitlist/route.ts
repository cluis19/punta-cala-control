import { joinWaitlist, listWaitlist } from '@/lib/features';
import { actorStore } from '@/lib/db';
import { body, clean, cleanMultiline, isDate, isTime, json, normalizePhone, sqlError, staffCtx, validEmail } from '@/lib/api';

export async function GET(req: Request) {
  const c = await staffCtx(req, 'staff', false); if ('res' in c) return c.res;
  return json({ rows: await listWaitlist(c.venue.id), timezone: c.venue.timezone });
}

// Staff add someone who asked by phone or at the door (the guest agreed to be notified when asked).
export async function POST(req: Request) {
  const c = await staffCtx(req, 'host', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });
  const b = await body(req); if (!b) return json({ error: 'bad_request' }, 400);
  const name = clean(b.name, 80); const email = b.email ? validEmail(b.email) : null; const phone = b.phone ? normalizePhone(b.phone) : null; const party = Number(b.party);
  if (!name) return json({ error: 'name' }, 422);
  if ((b.email && !email) || (b.phone && !phone) || (!email && !phone)) return json({ error: 'contact' }, 422);
  if (!isDate(b.date) || !Number.isInteger(party)) return json({ error: 'bad_request' }, 400);
  const earliest = b.earliest ? (isTime(b.earliest) ? b.earliest : undefined) : null; const latest = b.latest ? (isTime(b.latest) ? b.latest : undefined) : null;
  if (earliest === undefined || latest === undefined) return json({ error: 'bad_request' }, 400);
  try {
    const r = await joinWaitlist({ venueId: c.venue.id, date: b.date, party, earliest, latest, name, email, phone, locale: 'es', consent: true, notes: cleanMultiline(b.notes, 300) });
    return json({ id: r?.id }, 201);
  } catch (e) { return sqlError(e) ?? (console.error(e), json({ error: 'server' }, 500)); }
}
