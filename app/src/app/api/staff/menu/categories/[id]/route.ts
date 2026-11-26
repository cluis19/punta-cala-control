import { deleteCategory, moveRow, updateCategory } from '@/lib/features';
import { actorStore } from '@/lib/db';
import { body, isUuid, json, l10n, staffCtx } from '@/lib/api';

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await staffCtx(req, 'manager', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });
  const { id } = await ctx.params; const b = await body(req); if (!isUuid(id) || !b) return json({ error: 'bad_request' }, 400);
  if (b.move === 'up' || b.move === 'down') return (await moveRow('category', c.venue.id, id, b.move === 'up' ? -1 : 1)) ? json({ ok: true }) : json({ error: 'not_allowed' }, 409);
  const name = l10n(b.name, 60, true); if (!name) return json({ error: 'name' }, 422);
  return (await updateCategory(c.venue.id, id, name)) ? json({ ok: true }) : json({ error: 'not_found' }, 404);
}
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await staffCtx(req, 'manager', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });
  const { id } = await ctx.params; if (!isUuid(id)) return json({ error: 'bad_request' }, 400);
  return (await deleteCategory(c.venue.id, id)) ? json({ ok: true }) : json({ error: 'not_found' }, 404);
}
