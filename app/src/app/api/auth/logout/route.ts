import { clearSessionCookie, sameOrigin } from '@/lib/auth';
import { json } from '@/lib/api';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: 'bad_origin' }, 403);
  await clearSessionCookie();
  return json({ ok: true });
}
