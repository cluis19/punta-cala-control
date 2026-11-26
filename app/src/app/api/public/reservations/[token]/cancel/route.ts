import { cancelByToken } from '@/lib/repo';
import { json } from '@/lib/api';
import { clientIp, limited } from '@/lib/rate-limit';

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  if (limited('cancel:' + clientIp(req), 10, 60_000)) return json({ error: 'rate_limited' }, 429);
  const { token } = await ctx.params; if (!/^[0-9a-f]{32}$/.test(token)) return json({ error: 'not_found' }, 404);
  const r = await cancelByToken(token);
  if (r === 'ok' || r === 'already_closed') return json({ result: r });
  return json({ error: r }, r === 'not_found' ? 404 : 409);
}
