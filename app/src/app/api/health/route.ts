import { query } from '@/lib/db';
import { envWarnings } from '@/lib/env';
import { json } from '@/lib/api';

// Monitoring endpoint. Public answer: is the app up and can it reach the database. With  Authorization: Bearer $CRON_SECRET
// it also lists configuration problems (names only, never values) and the age of the oldest unsent email.
export async function GET(req: Request) {
  let db = false; try { db = (await query('select 1 as ok'))[0]?.ok === 1; } catch { db = false; }
  const detailed = !!process.env.CRON_SECRET && req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`;
  const base = { ok: db, db, time: new Date().toISOString() };
  if (!detailed) return json(base, db ? 200 : 503);
  const q = db ? (await query<{ stuck: number; failed: number }>(`select count(*) filter (where status = 'queued' and scheduled_for < now() - interval '15 minutes')::int as stuck, count(*) filter (where status = 'failed')::int as failed from messages`))[0] : { stuck: 0, failed: 0 };
  return json({ ...base, warnings: envWarnings(), emailsStuck: q.stuck, emailsFailed: q.failed }, db ? 200 : 503);
}
