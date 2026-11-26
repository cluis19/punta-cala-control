import { getMenu } from '@/lib/features';
import { json, staffCtx } from '@/lib/api';

export async function GET(req: Request) {
  const c = await staffCtx(req, 'staff', false); if ('res' in c) return c.res;
  return json({ categories: await getMenu(c.venue.id), slug: c.venue.slug });
}
