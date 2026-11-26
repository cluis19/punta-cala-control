import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient } from 'pg';

// One pool per server process. DATABASE_URL points at Supabase Postgres in production and at the local database in development.
const g = globalThis as unknown as { __pool?: Pool };
export const pool: Pool = g.__pool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX || 10), idleTimeoutMillis: 20_000 });
if (process.env.NODE_ENV !== 'production') g.__pool = pool;

// The signed-in staff member for the current request. Database triggers read it (via auth.uid()) to record WHO changed what.
export const actorStore = new AsyncLocalStorage<{ sid: string }>();
const MUTATES = /^\s*(insert|update|delete)\b|\b(create_reservation|assign_tables|block_tables|open_dates|offer_waitlist|join_waitlist)\(/i;

export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const actor = actorStore.getStore();
  if (!actor || !MUTATES.test(text)) return (await pool.query(text, params as never[])).rows as T[];
  const c = await pool.connect();
  try {
    await c.query('begin');
    // Supabase's auth.uid() reads these two settings. Transaction-local, so they never leak to another request.
    await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [actor.sid, JSON.stringify({ sub: actor.sid, role: 'service_role' })]);
    const r = await c.query(text, params as never[]);
    await c.query('commit');
    return r.rows as T[];
  } catch (e) { await c.query('rollback'); throw e; }
  finally { c.release(); }
}
export async function one<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  return (await query<T>(text, params))[0] ?? null;
}
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query('begin'); const r = await fn(c); await c.query('commit'); return r; }
  catch (e) { await c.query('rollback'); throw e; }
  finally { c.release(); }
}

/** The SQL functions raise stable messages (P0001). Map them to API errors. */
export function sqlCode(e: unknown): string | null {
  const err = e as { code?: string; message?: string; constraint?: string };
  if (err?.code === 'P0001' && err.message) return err.message;
  if (err?.code === '23P01') return 'table_unavailable';      // exclusion constraint: table already taken
  return null;
}
