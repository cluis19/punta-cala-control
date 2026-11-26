import { one } from '@/lib/db';
import { actorStore } from '@/lib/db';
import { body, isUuid, json, staffCtx } from '@/lib/api';
import { notifyChannels } from '@/lib/messaging';
import { sendDue } from '@/lib/email';

// offer: tell this person now (without waiting for the next scheduled run). cancel: remove from the list. booked: they got a table by other means.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await staffCtx(req, 'host', true); if ('res' in c) return c.res; actorStore.enterWith({ sid: c.s.sid });
  const { id } = await ctx.params; const b = await body(req);
  if (!isUuid(id) || !b || typeof b.action !== 'string') return json({ error: 'bad_request' }, 400);
  const own = await one('select 1 as x from waitlist_entries where id = $1 and venue_id = $2', [id, c.venue.id]); if (!own) return json({ error: 'not_found' }, 404);
  if (b.action === 'offer') {
    const r = await one<{ ok: boolean }>('select offer_waitlist($1::uuid, $2::text[], 2, true) as ok', [id, notifyChannels()]);
    if (!r?.ok) return json({ error: 'not_allowed' }, 409);
    sendDue(5).catch(e => console.error('send failed', e));
    return json({ ok: true });
  }
  const status = b.action === 'cancel' ? 'cancelled' : b.action === 'booked' ? 'booked' : null; if (!status) return json({ error: 'bad_request' }, 400);
  const r = await one<{ id: string }>(`update waitlist_entries set status = $2, updated_at = now() where id = $1 and status in ('waiting','offered') returning id`, [id, status]);
  return r ? json({ ok: true }) : json({ error: 'not_allowed' }, 409);
}
