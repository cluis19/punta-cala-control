// Small in-memory limiter for the public booking endpoints. Enough for one server process (the pilot);
// swap for a shared store (Redis / Supabase) before running several instances.
const hits = new Map<string, number[]>();
export function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now(); const arr = (hits.get(key) ?? []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(key, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < windowMs)) hits.delete(k);
  return arr.length > max;
}
/** Client address for rate limiting. Behind a proxy the LAST X-Forwarded-For entry is the one the proxy itself added,
 *  so anything an attacker writes on the left is ignored. Without a proxy there is no header and everyone shares one bucket. */
export function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) { const last = xff.split(',').map(s => s.trim()).filter(Boolean).at(-1); if (last) return last.slice(0, 64); }
  return req.headers.get('x-real-ip')?.slice(0, 64) || 'local';
}
