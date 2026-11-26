import { deleteItem, moveRow, setItemAvailable, updateItem } from '@/lib/features';
import { actorStore } from '@/lib/db';
import { body, isUuid, json, staffCtx } from '@/lib/api';
import { parseItem } from '@/lib/menu-input';

// Marking a dish as sold out is allowed to the host as well (it changes during service); everything else needs manager.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params; const b = await body(req);
  const onlyAvail = !!b && Object.keys(b).length === 1 && typeof b.is_available === 'boolean';
  const c = await staffCtx(req, onlyAvail ? 'host' : 'manager', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });
  if (!isUuid(id) || !b) return json({ error: 'bad_request' }, 400);
  if (onlyAvail) return (await setItemAvailable(c.venue.id, id, b.is_available as boolean)) ? json({ ok: true }) : json({ error: 'not_found' }, 404);
  if (b.move === 'up' || b.move === 'down') return (await moveRow('item', c.venue.id, id, b.move === 'up' ? -1 : 1)) ? json({ ok: true }) : json({ error: 'not_allowed' }, 409);
  const it = parseItem(b); if ('error' in it) return json({ error: it.error }, 422);
  return (await updateItem(c.venue.id, id, it)) ? json({ ok: true }) : json({ error: 'not_found' }, 404);
}
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await staffCtx(req, 'manager', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });
  const { id } = await ctx.params; if (!isUuid(id)) return json({ error: 'bad_request' }, 400);
  return (await deleteItem(c.venue.id, id)) ? json({ ok: true }) : json({ error: 'not_found' }, 404);
}
