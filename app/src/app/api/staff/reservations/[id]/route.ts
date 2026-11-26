import { setStatus, updateNotes } from '@/lib/repo';
import { actorStore } from '@/lib/db';
import { body, cleanMultiline, isUuid, json, staffCtx } from '@/lib/api';

// PATCH { action: 'seat' | 'unseat' | 'complete' | 'no_show' | 'cancel' | 'confirm' } or { notes, staffNotes }
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await staffCtx(req, 'host', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });   // writes in this request are attributed to this person (audit trail)
  const { id } = await ctx.params; if (!isUuid(id)) return json({ error: 'not_found' }, 404);
  const b = await body(req); if (!b) return json({ error: 'bad_request' }, 400);
  if (typeof b.action === 'string') {
    const r = await setStatus(id, c.venue.id, b.action);
    return r === 'ok' ? json({ ok: true }) : json({ error: r }, r === 'not_found' ? 404 : 409);
  }
  if ('notes' in b || 'staffNotes' in b) {
    await updateNotes(id, c.venue.id, cleanMultiline(b.notes, 500), cleanMultiline(b.staffNotes, 500));
    return json({ ok: true });
  }
  return json({ error: 'bad_request' }, 400);
}
