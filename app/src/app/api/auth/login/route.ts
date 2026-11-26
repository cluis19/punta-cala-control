import { loginWithPin, setSessionCookie, sameOrigin } from '@/lib/auth';
import { staffOrgForSlug } from '@/lib/repo';
import { body, isUuid, json } from '@/lib/api';
import { clientIp, limited } from '@/lib/rate-limit';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: 'bad_origin' }, 403);
  if (limited('login:' + clientIp(req), 12, 10 * 60_000)) return json({ error: 'rate_limited' }, 429);
  const b = await body(req); if (!b || !isUuid(b.staffId) || typeof b.pin !== 'string' || !/^\d{4,8}$/.test(b.pin)) return json({ error: 'bad_request' }, 400);
  const v = await staffOrgForSlug(process.env.DEFAULT_VENUE_SLUG || 'punta-cala'); if (!v) return json({ error: 'no_venue' }, 404);
  const r = await loginWithPin(v.org_id, b.staffId, b.pin);
  if (!r.ok) return json({ error: r.reason }, r.reason === 'locked' ? 423 : 401);
  await setSessionCookie(r.token);
  return json({ ok: true });
}
