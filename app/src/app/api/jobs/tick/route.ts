import { query } from '@/lib/db';
import { sendDue } from '@/lib/email';
import { json } from '@/lib/api';
import { notifyChannels } from '@/lib/messaging';

// Scheduled job (every few minutes): queue 24 h reminders (email / SMS / WhatsApp), offer freed tables to the waiting list,
// send everything that is due, anonymise guests past the retention period.
// Call with  Authorization: Bearer $CRON_SECRET.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return json({ error: 'unauthorized' }, 401);
  const ch = notifyChannels();
  const q = await query<{ n: number }>('select queue_reminders($1::text[]) as n', [ch]);
  const wl = (await query<{ r: { offered: number; expired: number; booked: number } }>('select process_waitlist($1::text[]) as r', [ch]))[0]?.r ?? { offered: 0, expired: 0, booked: 0 };
  const sent = await sendDue(50);
  const purged = await query<{ n: number }>('select purge_old_guests($1) as n', [Number(process.env.RETENTION_MONTHS || 24)]);
  return json({ queuedReminders: q[0]?.n ?? 0, waitlist: wl, purgedGuests: purged[0]?.n ?? 0, ...sent });
}
export const GET = POST;
