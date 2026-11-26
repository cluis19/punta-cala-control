import { blockConflicts, blockTables } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { body, clean, isIso, isUuid, json, sqlError, staffCtx } from '@/lib/api';

// Block tables for a time range. Without force it refuses (409) when bookings overlap; the screen shows how many.
export async function POST(req: Request) {
  const c = await staffCtx(req, 'host', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const b = await body(req);
  if (!b || !Array.isArray(b.tables) || !b.tables.length || b.tables.length > 60 || !b.tables.every(isUuid) || !isIso(b.from) || !isIso(b.to)) return json({ error: 'bad_request' }, 400);
  if (new Date(b.to as string) <= new Date(b.from as string)) return json({ error: 'bad_request' }, 400);
  if (b.dryRun === true) return json({ rows: await blockConflicts(c.venue.id, b.tables as string[], new Date(b.from as string).toISOString(), new Date(b.to as string).toISOString()) });
  try {
    const r = await blockTables(c.venue.id, b.tables as string[], new Date(b.from).toISOString(), new Date(b.to).toISOString(), clean(b.reason, 120), null, b.force === true);
    return json({ affected: r?.n ?? 0 }, 201);
  } catch (e) { return sqlError(e) ?? (console.error(e), json({ error: 'server' }, 500)); }
}
