import { createItem } from '@/lib/features';
import { actorStore } from '@/lib/db';
import { body, isUuid, json, staffCtx } from '@/lib/api';
import { parseItem } from '@/lib/menu-input';

export async function POST(req: Request) {
  const c = await staffCtx(req, 'manager', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });
  const b = await body(req); if (!b || !isUuid(b.categoryId)) return json({ error: 'bad_request' }, 400);
  const it = parseItem(b); if ('error' in it) return json({ error: it.error }, 422);
  const id = await createItem(c.venue.org_id, c.venue.id, b.categoryId, it);
  return id ? json({ id }, 201) : json({ error: 'not_found' }, 404);
}
