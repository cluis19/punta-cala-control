import { createCategory } from '@/lib/features';
import { actorStore } from '@/lib/db';
import { body, json, l10n, staffCtx } from '@/lib/api';

export async function POST(req: Request) {
  const c = await staffCtx(req, 'manager', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });
  const b = await body(req); const name = b && l10n(b.name, 60, true); if (!name) return json({ error: 'name' }, 422);
  return json({ id: await createCategory(c.venue.org_id, c.venue.id, name) }, 201);
}
