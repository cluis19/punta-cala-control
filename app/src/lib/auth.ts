import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { one, query } from './db';

// Staff sign in with a PIN on the venue's devices. The session is a signed cookie. A PIN is weak by itself,
// so it is rate limited per staff member (5 wrong tries lock for 5 minutes) and owner/manager should move to a
// stronger sign-in (magic link) before the product is sold to other venues.

export type Role = 'owner' | 'manager' | 'host' | 'staff';
export type Session = { sid: string; org: string; name: string; role: Role; exp: number };
const COOKIE = 'farito_session';
const TTL_S = 60 * 60 * 12;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be set (32+ characters)');
  return s;
}
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
function sign(payload: string) { return createHmac('sha256', secret()).update(payload).digest('base64url'); }

export function hashPin(pin: string): string {
  const salt = randomBytes(16); const h = scryptSync(pin, salt, 32);
  return `scrypt$${salt.toString('base64url')}$${h.toString('base64url')}`;
}
export function verifyPin(pin: string, stored: string): boolean {
  const [, saltB64, hB64] = stored.split('$'); if (!saltB64 || !hB64) return false;
  const h = scryptSync(pin, Buffer.from(saltB64, 'base64url'), 32); const exp = Buffer.from(hB64, 'base64url');
  return h.length === exp.length && timingSafeEqual(h, exp);
}

export function makeToken(s: Omit<Session, 'exp'>): string {
  const body = b64(JSON.stringify({ ...s, exp: Math.floor(Date.now() / 1000) + TTL_S }));
  return `${body}.${sign(body)}`;
}
export function readToken(tok: string | undefined | null): Session | null {
  if (!tok) return null; const [body, mac] = tok.split('.'); if (!body || !mac) return null;
  const good = sign(body); if (mac.length !== good.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  try { const s = JSON.parse(Buffer.from(body, 'base64url').toString()) as Session; return s.exp > Date.now() / 1000 ? s : null; } catch { return null; }
}

export async function getSession(): Promise<Session | null> {
  return readToken((await cookies()).get(COOKIE)?.value);
}
export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: TTL_S });
}
export async function clearSessionCookie() { (await cookies()).delete(COOKIE); }

const RANK: Record<Role, number> = { staff: 0, host: 1, manager: 2, owner: 3 };
export function atLeast(role: Role, min: Role) { return RANK[role] >= RANK[min]; }

/** Staff API guard: returns the session or a Response to send back. */
export async function requireRole(min: Role): Promise<{ s: Session } | { res: Response }> {
  const s = await getSession();
  if (!s) return { res: Response.json({ error: 'unauthenticated' }, { status: 401 }) };
  if (!atLeast(s.role, min)) return { res: Response.json({ error: 'forbidden' }, { status: 403 }) };
  return { s };
}

/** Mutating requests must come from our own pages (blocks cross-site form posts even with SameSite=Lax gaps). */
export function sameOrigin(req: Request): boolean {
  const o = req.headers.get('origin'); if (!o) return true;           // non-browser clients (tests, curl) send no Origin
  const host = req.headers.get('host'); try { return new URL(o).host === host; } catch { return false; }
}

export async function loginWithPin(orgId: string, staffId: string, pin: string): Promise<{ ok: true; token: string } | { ok: false; reason: 'wrong' | 'locked' }> {
  const m = await one<{ id: string; org_id: string; name: string; role: Role; pin_hash: string; locked_until: string | null; is_active: boolean }>(
    'select id, org_id, name, role, pin_hash, locked_until, is_active from staff_members where id = $1 and org_id = $2', [staffId, orgId]);
  if (!m || !m.is_active) return { ok: false, reason: 'wrong' };
  if (m.locked_until && new Date(m.locked_until) > new Date()) return { ok: false, reason: 'locked' };
  if (!verifyPin(pin, m.pin_hash)) {
    await query(`update staff_members set
                   locked_until = case when failed_attempts + 1 >= 5 then now() + interval '5 minutes' else locked_until end,
                   failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end where id = $1`, [m.id]);
    return { ok: false, reason: 'wrong' };
  }
  await query('update staff_members set failed_attempts = 0, locked_until = null where id = $1', [m.id]);
  return { ok: true, token: makeToken({ sid: m.id, org: m.org_id, name: m.name, role: m.role }) };
}
