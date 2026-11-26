// Creates the first staff members for Restaurante Punta Cala. PINs come from the environment so nothing weak is committed;
// in development, fixed test PINs are used and printed.
import pg from 'pg';
import { randomBytes, scryptSync } from 'node:crypto';

const pins = {
  owner: process.env.PIN_OWNER || '471100',
  manager: process.env.PIN_MANAGER || '582200',
  host: process.env.PIN_HOST || '6933',
};
// The defaults above are for the local development database only (this repository may be public): refuse them anywhere else.
const local = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL || 'localhost');
if (!local && !(process.env.PIN_OWNER && process.env.PIN_MANAGER && process.env.PIN_HOST)) { console.error('Set PIN_OWNER, PIN_MANAGER and PIN_HOST (your own PINs) before creating staff on a non-local database.'); process.exit(1); }
// owner and manager can open dates, close days and see everything: require 6 to 8 digits. Host: 4 to 8.
for (const [role, pin] of Object.entries(pins)) {
  const min = role === 'host' ? 4 : 6;
  if (!new RegExp(`^\\d{${min},8}$`).test(pin)) { console.error(`PIN for ${role} must be ${min} to 8 digits`); process.exit(1); }
}
const hash = (pin) => { const salt = randomBytes(16); return `scrypt$${salt.toString('base64url')}$${scryptSync(pin, salt, 32).toString('base64url')}`; };
const c = new pg.Client(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : { host: process.env.PGHOST || '/tmp', port: Number(process.env.PGPORT || 5433), user: 'postgres', database: 'farito' });
await c.connect();
const org = (await c.query('select org_id from venues where slug = $1', [process.env.DEFAULT_VENUE_SLUG || 'punta-cala'])).rows[0]?.org_id;
if (!org) { console.error('venue not found: load the SQL files first'); process.exit(1); }
if ((await c.query('select count(*)::int as n from staff_members where org_id = $1', [org])).rows[0].n > 0 && process.env.RESET_STAFF !== '1') { console.error('staff already exist: use scripts/staff.mjs, or RESET_STAFF=1 to replace everyone'); process.exit(1); }
if (process.env.RESET_STAFF === '1') await c.query('delete from staff_members where org_id = $1', [org]);
for (const [name, role] of [['Dueño', 'owner'], ['Encargado', 'manager'], ['Anfitrión', 'host']]) {
  await c.query('insert into staff_members (org_id, name, role, pin_hash) values ($1,$2,$3,$4)', [org, name, role, hash(pins[role])]);
}
await c.end();
console.log('staff created (dev PINs): owner', pins.owner, '· manager', pins.manager, '· host', pins.host);
