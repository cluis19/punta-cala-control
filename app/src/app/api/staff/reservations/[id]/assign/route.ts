import { assignTables } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { body, isUuid, json, sqlError, staffCtx } from '@/lib/api';
import { query } from '@/lib/db';

// Assign or change the tables of a booking (also how a large-party request becomes a confirmed booking).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await staffCtx(req, 'host', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const { id } = await ctx.params; if (!isUuid(id)) return json({ error: 'not_found' }, 404);
  const b = await body(req); const tables = b?.tables;
  if (!Array.isArray(tables) || !tables.length || tables.length > 12 || !tables.every(isUuid)) return json({ error: 'bad_request' }, 400);
  const mine = await query('select 1 from reservations where id = $1 and venue_id = $2', [id, c.venue.id]);
  if (!mine.length) return json({ error: 'not_found' }, 404);
  try { await assignTables(id, tables, b?.confirm !== false); return json({ ok: true }); }
  catch (e) { return sqlError(e) ?? (console.error(e), json({ error: 'server' }, 500)); }
}
