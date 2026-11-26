import { requireRole, sameOrigin, type Role, type Session } from './auth';
import { getStaffVenue, type Venue } from './repo';
import { sqlCode } from './db';

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
// Round-trips the date: V8 accepts 2026-02-30 as 2 March, but Postgres rejects it (that used to be a 500).
export const isDate = (v: unknown): v is string => { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const d = new Date(v + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; };
export const isIso = (v: unknown): v is string => typeof v === 'string' && v.length < 40 && !Number.isNaN(Date.parse(v));
export const clean = (v: unknown, max: number): string | null => { if (typeof v !== 'string') return null; const s = v.trim().replace(/\s+/g, ' ').slice(0, max); return s || null; };
export const cleanMultiline = (v: unknown, max: number): string | null => { if (typeof v !== 'string') return null; const s = v.trim().slice(0, max); return s || null; };

/** Normalise a phone to E.164. Spanish numbers without a prefix get +34. Returns null when it cannot be valid. */
export function normalizePhone(v: unknown): string | null {
  if (typeof v !== 'string') return null; let p = v.replace(/[\s().-]/g, '');
  if (!p) return null; if (p.startsWith('00')) p = '+' + p.slice(2);
  if (!p.startsWith('+') && /^[6-9]\d{8}$/.test(p)) p = '+34' + p;
  return /^\+[1-9]\d{6,14}$/.test(p) ? p : null;
}
export const validEmail = (v: unknown): string | null => (typeof v === 'string' && v.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())) ? v.trim().toLowerCase() : null;

/** Map the stable messages raised by the SQL functions to HTTP responses. */
export function sqlError(e: unknown): Response | null {
  const code = sqlCode(e); if (!code) return null;
  const conflict = ['no_table_available', 'shift_full', 'table_unavailable', 'conflicts_with_reservations', 'duplicate_booking'];
  if (conflict.includes(code)) return json({ error: code }, 409);
  return json({ error: code }, 422);
}

export async function staffCtx(req: Request, min: Role, mutating: boolean): Promise<{ s: Session; venue: Venue } | { res: Response }> {
  if (mutating && !sameOrigin(req)) return { res: json({ error: 'bad_origin' }, 403) };
  const g = await requireRole(min); if ('res' in g) return g;
  const venue = await getStaffVenue(g.s.org); if (!venue) return { res: json({ error: 'no_venue' }, 404) };
  return { s: g.s, venue };
}

export async function body(req: Request): Promise<Record<string, unknown> | null> {
  try { const b = await req.json(); return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : null; } catch { return null; }
}

/** Per-language text {es,en,fr,de}. Spanish is required for names; other languages fall back to Spanish on the guest page. */
export function l10n(v: unknown, max: number, requireEs: boolean): Record<string, string> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return requireEs ? null : {};
  const out: Record<string, string> = {};
  for (const l of ['es', 'en', 'fr', 'de']) { const s = clean((v as Record<string, unknown>)[l], max); if (s) out[l] = s; }
  return requireEs && !out.es ? null : out;
}
export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
