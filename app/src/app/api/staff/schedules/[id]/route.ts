import { deleteOpening } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { isUuid, json, staffCtx } from '@/lib/api';

// Remove a one-off opening (only exception schedules; the yearly seasons cannot be removed from here).
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await staffCtx(req, 'manager', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const { id } = await ctx.params; if (!isUuid(id)) return json({ error: 'not_found' }, 404);
  await deleteOpening(id, c.venue.id); return json({ ok: true });
}
