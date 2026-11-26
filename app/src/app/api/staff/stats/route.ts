import { getStats, reservationsForCsv } from '@/lib/features';
import { isDate, json, staffCtx } from '@/lib/api';
import { todayIn } from '@/lib/time';

// Statistics for the owner and managers: bookings, covers, no-shows, cancellations. ?from=YYYY-MM-DD&to=YYYY-MM-DD (venue local dates).
// ?format=csv downloads the reservations behind the numbers (one row each).
const MAX_DAYS = 400;
const day = (s: string) => Date.parse(s + 'T00:00:00Z');
const cell = (v: unknown) => { let s = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };   // quoted, and neutralised against spreadsheet formulas

export async function GET(req: Request) {
  const c = await staffCtx(req, 'manager', false); if ('res' in c) return c.res;
  const u = new URL(req.url); const today = todayIn(c.venue.timezone);
  const to = u.searchParams.get('to') ?? today;
  const from = u.searchParams.get('from') ?? new Date(day(to) - 29 * 86400_000).toISOString().slice(0, 10);
  if (!isDate(from) || !isDate(to) || to < from || (day(to) - day(from)) / 86400_000 > MAX_DAYS) return json({ error: 'bad_request' }, 400);
  if (u.searchParams.get('format') === 'csv') {
    const rows = await reservationsForCsv(c.venue.id, c.venue.timezone, from, to);
    const head = ['fecha', 'hora', 'personas', 'estado', 'origen', 'servicio', 'nombre', 'telefono', 'email', 'dias_de_antelacion', 'comentarios'];
    const body = rows.map(r => [r.date, r.time, r.party_size, r.status, r.source, r.shift, r.name, r.phone, r.email, r.lead_days, r.notes].map(cell).join(','));
    return new Response('﻿' + [head.join(','), ...body].join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="reservas-${from}_${to}.csv"`, 'Cache-Control': 'no-store' } });
  }
  return json({ stats: await getStats(c.venue.id, from, to), from, to, today });
}
