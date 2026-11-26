import { getReservationByToken } from '@/lib/repo';
import { json } from '@/lib/api';
import { clientIp, limited } from '@/lib/rate-limit';

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  if (limited('tok:' + clientIp(req), 60, 60_000)) return json({ error: 'rate_limited' }, 429);
  const { token } = await ctx.params; if (!/^[0-9a-f]{32}$/.test(token)) return json({ error: 'not_found' }, 404);
  const r = await getReservationByToken(token); if (!r) return json({ error: 'not_found' }, 404);
  return json(r);
}
