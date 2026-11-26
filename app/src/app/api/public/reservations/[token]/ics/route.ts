import { getReservationByToken } from '@/lib/repo';

const fmt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');

// Calendar file for the guest. Times are UTC instants, so every calendar shows the right local time.
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params; if (!/^[0-9a-f]{32}$/.test(token)) return new Response('not found', { status: 404 });
  const r = await getReservationByToken(token); if (!r || r.status === 'cancelled') return new Response('not found', { status: 404 });
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Farito//Reservas//ES', 'BEGIN:VEVENT', `UID:${r.id}@farito`, `DTSTAMP:${fmt(new Date().toISOString())}`,
    `DTSTART:${fmt(r.start_at)}`, `DTEND:${fmt(r.end_at)}`, `SUMMARY:${esc(r.venue_name)}`, `LOCATION:${esc('Cala del Moral, Rincón de la Victoria, Málaga')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return new Response(body, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="reserva.ics"', 'Cache-Control': 'no-store' } });
}
