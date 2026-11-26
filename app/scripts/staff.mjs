// Manage staff from the command line (there is no admin screen yet).
//   node scripts/staff.mjs list
//   node scripts/staff.mjs add "Nombre" host 6933
//   node scripts/staff.mjs pin "Nombre" 482910
//   node scripts/staff.mjs off "Nombre"      (deactivate)      node scripts/staff.mjs on "Nombre"
// Connection: DATABASE_URL, or PGHOST/PGPORT for the local development database.
// Roles: owner, manager, host, staff (read-only). Owner and manager PINs need 6 to 8 digits; host and staff 4 to 8.
import pg from 'pg';
import { randomBytes, scryptSync } from 'node:crypto';

const [cmd, name, a, b] = process.argv.slice(2);
const hash = (pin) => { const salt = randomBytes(16); return `scrypt$${salt.toString('base64url')}$${scryptSync(pin, salt, 32).toString('base64url')}`; };
const need = (cond, msg) => { if (!cond) { console.error(msg); process.exit(1); } };
const minLen = (role) => (['owner', 'manager'].includes(role) ? 6 : 4);

const c = new pg.Client(process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL }
  : { host: process.env.PGHOST || '/tmp', port: Number(process.env.PGPORT || 5433), user: 'postgres', database: 'farito' });
await c.connect();
const org = (await c.query('select org_id from venues where slug = $1', [process.env.DEFAULT_VENUE_SLUG || 'punta-cala'])).rows[0]?.org_id;
need(org, 'venue not found');

try {
  if (cmd === 'list') {
    for (const r of (await c.query('select name, role, is_active, locked_until from staff_members where org_id = $1 order by created_at', [org])).rows) {
      const locked = r.locked_until && new Date(r.locked_until) > new Date() ? ` · bloqueado hasta ${r.locked_until.toISOString()}` : '';
      console.log(`${r.name} · ${r.role}${r.is_active ? '' : ' · desactivado'}${locked}`);
    }
  } else if (cmd === 'add') {
    need(['owner', 'manager', 'host', 'staff'].includes(a), 'role must be owner, manager, host or staff');
    need(new RegExp(`^\\d{${minLen(a)},8}$`).test(b || ''), `PIN for ${a} must be ${minLen(a)} to 8 digits`);
    await c.query('insert into staff_members (org_id, name, role, pin_hash) values ($1,$2,$3,$4)', [org, name, a, hash(b)]);
    console.log('creado:', name, a);
  } else if (cmd === 'pin') {
    const r = (await c.query('select role from staff_members where org_id = $1 and name = $2', [org, name])).rows[0];
    need(r, 'no such person');
    need(new RegExp(`^\\d{${minLen(r.role)},8}$`).test(a || ''), `PIN for ${r.role} must be ${minLen(r.role)} to 8 digits`);
    await c.query('update staff_members set pin_hash = $3, failed_attempts = 0, locked_until = null where org_id = $1 and name = $2', [org, name, hash(a)]);
    console.log('PIN cambiado:', name);
  } else if (cmd === 'off' || cmd === 'on') {
    const n = (await c.query('update staff_members set is_active = $3 where org_id = $1 and name = $2', [org, name, cmd === 'on'])).rowCount;
    need(n, 'no such person');
    console.log(name, cmd === 'on' ? 'activado' : 'desactivado');
  } else {
    need(false, 'usage: list | add <name> <role> <pin> | pin <name> <pin> | off <name> | on <name>');
  }
} finally { await c.end(); }
