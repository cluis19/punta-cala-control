// Critical-flow, security, accessibility and layout tests. See ../../../test-plan.md for the case IDs.
// Needs: server running (default http://localhost:3000), LOCAL database. Resets booking data. Rate-limit cases run last.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import crypto from 'node:crypto';
import pg from 'pg';

const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
const AXE = new URL('../../node_modules/axe-core/axe.min.js', import.meta.url).pathname;

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const DB = process.env.DATABASE_URL || 'postgres://postgres@localhost:5433/farito';
if (!/localhost|127\.0\.0\.1/.test(DB)) throw new Error('Refusing to reset a non-local database.');
const env = Object.fromEntries(fs.readFileSync(new URL('../../.env.local', import.meta.url), 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const SECRET = process.env.SESSION_SECRET || env.SESSION_SECRET;

const db = new pg.Client({ connectionString: DB }); await db.connect();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
await db.query('truncate reservations, guests, messages, venue_closures, table_blocks, audit_log cascade');
await db.query('delete from venue_schedules where priority >= 100');
await db.query(`delete from organizations where name = 'Otro E2E'`);
await db.query(`delete from staff_members where name in ('Prueba','Bloqueo')`);
await db.query('update staff_members set failed_attempts = 0, locked_until = null');
await db.query('update venues set cancel_cutoff_hours = 2 where slug = $1', ['punta-cala']);

const results = []; const bugs5xx = []; const consoleErrors = [];
async function step(name, fn) {
  try { await fn(); results.push([true, name]); console.log('PASS', name); }
  catch (e) { results.push([false, name, e.message.split('\n')[0]]); console.log('FAIL', name, '\n     ', e.message.split('\n').slice(0, 4).join('\n      ')); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m ?? 'expected'}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
const ok = (c, m) => { if (!c) throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------------ helpers
let ipN = 0; const freshIp = () => `10.${(ipN >> 8) & 255}.${ipN & 255}.${(ipN++ % 200) + 1}`;
const J = { 'Content-Type': 'application/json' };
async function pub(path, { method = 'GET', body, headers = {}, ip = freshIp() } = {}) {
  const r = await fetch(BASE + path, { method, headers: { ...(body !== undefined ? J : {}), 'x-forwarded-for': ip, ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  if (r.status >= 500) bugs5xx.push(`${method} ${path} -> ${r.status}`);
  return { status: r.status, data, headers: r.headers };
}
async function login(name, pin) {
  const staff = (await pub('/api/auth/staff')).data.staff; const s = staff.find(x => x.name === name); if (!s) throw new Error('no staff ' + name);
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { ...J, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ staffId: s.id, pin }) });
  return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0], raw: r.headers.get('set-cookie') || '', id: s.id };
}
async function staff(cookie, method, path, body, headers = {}) {
  const r = await fetch(BASE + path, { method, headers: { ...(body !== undefined ? J : {}), cookie, 'x-forwarded-for': freshIp(), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  if (r.status >= 500) bugs5xx.push(`${method} ${path} -> ${r.status}`);
  return { status: r.status, data };
}
const hashPin = pin => { const salt = crypto.randomBytes(16); return `scrypt$${salt.toString('base64url')}$${crypto.scryptSync(pin, salt, 32).toString('base64url')}`; };
const forge = (payload, secret = SECRET) => { const body = Buffer.from(JSON.stringify(payload)).toString('base64url'); return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`; };

const ymd = d => d.toISOString().slice(0, 10);
const addD = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const od = (await pub(`/api/public/venues/punta-cala/open-days?from=${addD(today, 2)}&to=${addD(today, 40)}`)).data;
const openDays = od.days.filter(d => d.is_open).map(d => d.day);
const venue = (await pub('/api/public/venues/punta-cala')).data; const Z = Object.fromEntries(venue.zones.map(z => [z.name, z.id]));
const slotsFor = async (date, party, zone) => (await pub(`/api/public/venues/punta-cala/slots?date=${date}&party=${party}${zone ? '&zone=' + zone : ''}`)).data.slots;
const book = (b, opts) => pub('/api/public/venues/punta-cala/reservations', { method: 'POST', body: b, ...opts });
console.log('open days:', openDays.slice(0, 6).join(' '));

const host = await login('Anfitrión', '6933'); const owner = await login('Dueño', '471100');
ok(host.cookie && owner.cookie, 'staff login for the test run');

// ================================================================== BOOKING ENGINE
await step('F01-E1 12 parallel online bookings for the one table that fits 10: exactly one wins', async () => {
  const date = openDays[2]; const slot = (await slotsFor(date, 10, Z['Salón']))[6].slot_at;
  const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => book({ startAt: slot, party: 10, zoneId: Z['Salón'], name: `Race ${i}`, email: `race${i}@example.com` })));
  const codes = rs.map(r => r.status).sort(); eq(codes.filter(c => c === 201).length, 1, 'winners: ' + codes.join(','));
  ok(rs.filter(r => r.status !== 201).every(r => r.status === 409 && r.data.error === 'no_table_available'), 'losers are clean 409s: ' + JSON.stringify(rs.filter(r => r.status !== 201).map(r => r.data)));
  const t = (await q(`select count(*)::int as n from reservation_tables rt join reservations r on r.id = rt.reservation_id where r.start_at = $1 and rt.active`, [slot]))[0].n; eq(t, 4, 'one S8 combo = 4 modules locked');
});

await step('F02-E1 8 parallel staff bookings for the same tables: one wins, others 409', async () => {
  const tid = (await q(`select id from tables where name in ('V1','V2') order by name`)).map(r => r.id); const date = openDays[3]; const slot = (await slotsFor(date, 2, Z['Terraza']))[2].slot_at;
  const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => staff(host.cookie, 'POST', '/api/staff/reservations', { name: `Staff race ${i}`, phone: `61100000${i}`, party: 4, startAt: slot, source: 'staff', tables: tid })));
  eq(rs.filter(r => r.status === 201).length, 1, 'winners: ' + rs.map(r => r.status).join(',')); ok(rs.filter(r => r.status !== 201).every(r => r.status === 409), 'losers 409');
});

await step('F01-E2 idempotency: same key twice (sequential) gives the same booking', async () => {
  const slot = (await slotsFor(openDays[4], 2, null))[10].slot_at; const key = crypto.randomUUID(); const body = { startAt: slot, party: 2, name: 'Idem Uno', email: 'idem1@example.com' };
  const a = await book(body, { headers: { 'Idempotency-Key': key } }); const b = await book(body, { headers: { 'Idempotency-Key': key } });
  eq([a.status, b.status], [201, 201]); eq(a.data.token, b.data.token, 'same token'); eq((await q(`select count(*)::int as n from reservations where idempotency_key = $1`, [key]))[0].n, 1);
});

await step('F01-E2 idempotency: 6 parallel requests with one key never return a 5xx and create one booking', async () => {
  const slot = (await slotsFor(openDays[4], 2, null))[12].slot_at; const key = crypto.randomUUID();
  const rs = await Promise.all(Array.from({ length: 6 }, () => book({ startAt: slot, party: 2, name: 'Idem Par', email: 'idem2@example.com' }, { headers: { 'Idempotency-Key': key } })));
  ok(rs.every(r => r.status === 201), 'statuses: ' + rs.map(r => r.status).join(',')); eq(new Set(rs.map(r => r.data.token)).size, 1, 'one token');
  eq((await q(`select count(*)::int as n from reservations where idempotency_key = $1`, [key]))[0].n, 1);
});

await step('F01-E3 / F11-E1 party boundaries: 10 confirmed with tables, 11 and 40 are requests, invalid refused', async () => {
  const date = openDays[5]; const mk = async (party, i) => { const s = await slotsFor(date, party, null); return book({ startAt: s[4 * i].slot_at, party, name: `Party ${party}`, email: `p${party}@example.com` }); };
  const r10 = await mk(10, 0); eq(r10.status, 201); eq(r10.data.request, false);
  const r11 = await mk(11, 1); eq(r11.status, 201); eq(r11.data.request, true, '11 = request'); const r40 = await mk(40, 2); eq(r40.data.request, true);
  const row = tok => q(`select status, needs_followup, (select count(*)::int from reservation_tables where reservation_id = r.id) as t from reservations r where public_token = $1`, [tok]);
  eq((await row(r10.data.token))[0], { status: 'confirmed', needs_followup: false, t: 4 }); eq((await row(r11.data.token))[0], { status: 'pending', needs_followup: true, t: 0 });
  const slot = (await slotsFor(date, 2, null))[0].slot_at;
  for (const p of [41, 0, -1, 2.5, 'abc', null]) { const r = await book({ startAt: slot, party: p, name: 'X', email: 'x@example.com' }); ok([422].includes(r.status), `party ${JSON.stringify(p)} -> ${r.status}`); }
});

await step('F01-E4 the same guest cannot double-book the same time with a fresh key', async () => {
  const slot = (await slotsFor(openDays[6], 2, null))[5].slot_at; const body = { startAt: slot, party: 2, name: 'Doble Reserva', email: 'doble@example.com' };
  const a = await book(body, { headers: { 'Idempotency-Key': crypto.randomUUID() } }); const b = await book(body, { headers: { 'Idempotency-Key': crypto.randomUUID() } });
  eq(a.status, 201); eq(b.status, 409, 'second identical booking'); eq(b.data.error, 'duplicate_booking');
});

await step('F01-E5 two guests sharing a phone keep their own names on their bookings', async () => {
  const s = await slotsFor(openDays[6], 2, null);
  const a = await book({ startAt: s[14].slot_at, party: 2, name: 'Ana Compartida', phone: '611555000' }); const b = await book({ startAt: s[16].slot_at, party: 2, name: 'Pedro Compartido', phone: '611555000' });
  eq([a.status, b.status], [201, 201]); const ag = (await staff(host.cookie, 'GET', `/api/staff/agenda?date=${openDays[6]}`)).data.rows.map(r => r.guest_name);
  ok(ag.includes('Ana Compartida') && ag.includes('Pedro Compartido'), 'agenda names: ' + ag.join(' | '));
});

await step('F01-E6 long text, emoji and accents are stored intact or truncated, never an error', async () => {
  const s = await slotsFor(openDays[7], 2, null); const long = 'ñ'.repeat(10_000);
  const r = await book({ startAt: s[1].slot_at, party: 2, name: 'José 🦐 Núñez-Ødegård', email: 'emoji@example.com', notes: long + ' 🍤' }); eq(r.status, 201);
  const d = (await q(`select g.name, length(r.notes) as n from reservations r join guests g on g.id = r.guest_id where r.public_token = $1`, [r.data.token]))[0]; eq(d.name, 'José 🦐 Núñez-Ødegård'); eq(d.n, 500, 'notes truncated');
  const r2 = await book({ startAt: s[2].slot_at, party: 2, name: 'N'.repeat(10_000), email: 'longname@example.com' }); eq(r2.status, 201);
  eq((await q(`select length(g.name)::int as n from reservations r join guests g on g.id = r.guest_id where r.public_token = $1`, [r2.data.token]))[0].n, 80);
});

await step('F01-E7 phone numbers are normalised to E.164; garbage is refused', async () => {
  const s = await slotsFor(openDays[7], 2, null); const cases = [['611 222 333', '+34611222333'], ['0034611222444', '+34611222444'], ['+34 (611) 222-555', '+34611222555'], ['+44 7700 900123', '+447700900123']];
  for (const [i, [raw, want]] of cases.entries()) { const r = await book({ startAt: s[6 + 2 * i].slot_at, party: 2, name: 'Tel ' + i, phone: raw }); eq(r.status, 201, raw); eq((await q(`select g.phone from reservations r join guests g on g.id = r.guest_id where r.public_token = $1`, [r.data.token]))[0].phone, want); }
  for (const bad of ['123', 'abcdefghi', '+0000000', '6112223334444555']) eq((await book({ startAt: s[0].slot_at, party: 2, name: 'Bad', phone: bad })).status, 422, bad);
});

await step('F01-E10 daylight saving: 13:30 local stays 13:30 on 27/28 March and 30/31 October 2027', async () => {
  const cases = [['2027-03-27T12:30:00Z', '2027-03-27'], ['2027-03-28T11:30:00Z', '2027-03-28'], ['2027-10-30T11:30:00Z', '2027-10-30'], ['2027-10-31T12:30:00Z', '2027-10-31']];
  for (const [iso, d] of cases) {
    const r = await staff(host.cookie, 'POST', '/api/staff/reservations', { name: 'DST ' + d, phone: `6${'1133'}${d.slice(5, 7)}${d.slice(8)}`, party: 2, startAt: iso, source: 'staff' }); eq(r.status, 201, d + ' ' + JSON.stringify(r.data));
    const row = (await staff(host.cookie, 'GET', `/api/staff/agenda?date=${d}`)).data.rows.find(x => x.guest_name === 'DST ' + d); ok(row, 'in agenda of ' + d);
    eq(new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(row.start_at)), '13:30', d);
  }
});

await step('F12-N1 cancel cut-off, double cancel, unknown token', async () => {
  const slot = (await slotsFor(openDays[8], 2, null))[3].slot_at; const r = await book({ startAt: slot, party: 2, name: 'Cancel Corte', email: 'corte@example.com' }); const tok = r.data.token;
  await db.query(`update venues set cancel_cutoff_hours = 24 * 400 where slug = 'punta-cala'`);
  try { const late = await pub(`/api/public/reservations/${tok}/cancel`, { method: 'POST' }); eq(late.status, 409); eq(late.data.error, 'too_late'); const page = await (await fetch(`${BASE}/b/${tok}`)).text(); ok(!page.includes('Cancelar reserva') && page.includes('Ya no se puede cancelar'), 'cancel button hidden inside the cut-off'); }
  finally { await db.query(`update venues set cancel_cutoff_hours = 2 where slug = 'punta-cala'`); }
  eq((await pub(`/api/public/reservations/${tok}/cancel`, { method: 'POST' })).status, 200); const again = await pub(`/api/public/reservations/${tok}/cancel`, { method: 'POST' }); eq([again.status, again.data.result], [200, 'already_closed']);
  eq((await pub(`/api/public/reservations/${'0'.repeat(32)}/cancel`, { method: 'POST' })).status, 404); eq((await pub(`/api/public/reservations/not-a-token/cancel`, { method: 'POST' })).status, 404);
});

await step('F02-E2 a large-party request without tables cannot be seated or marked as completed', async () => {
  const id = (await q(`select r.id from reservations r where needs_followup limit 1`))[0].id;
  const r = await staff(host.cookie, 'PATCH', `/api/staff/reservations/${id}`, { action: 'seat' }); eq(r.status, 409, 'seat request without a table');
  eq((await q('select status from reservations where id = $1', [id]))[0].status, 'pending');
});

// ================================================================== INPUT SAFETY
await step('F01-N1 SQL-looking and malformed input is refused or stored literally; tables survive', async () => {
  const before = (await q('select count(*)::int as n from guests'))[0].n;
  eq((await pub(`/api/public/venues/punta-cala/slots?date=${encodeURIComponent("2026-11-28' or '1'='1")}&party=2`)).status, 400);
  eq((await pub(`/api/public/venues/punta-cala/slots?date=${openDays[0]}&party=2&zone=${encodeURIComponent("x'; drop table guests;--")}`)).status, 400);
  eq((await pub(`/api/public/venues/${encodeURIComponent("punta-cala' or 1=1--")}`)).status, 404);
  eq((await pub(`/api/public/reservations/${encodeURIComponent("' or 1=1--")}`)).status, 404);
  eq((await pub('/api/public/venues/punta-cala/reservations', { method: 'POST', body: '{not json' })).status, 400); eq((await pub('/api/public/venues/punta-cala/reservations', { method: 'POST', body: '' })).status, 400);
  eq((await pub('/api/public/venues/punta-cala/reservations', { method: 'POST', body: '[1,2,3]' })).status, 400);
  const s = await slotsFor(openDays[7], 2, null); const evil = `Robert'); DROP TABLE guests;-- <img src=x onerror="window.__xss=1">`;
  const r = await book({ startAt: s[16].slot_at, party: 2, name: evil, email: 'evil@example.com', notes: '<script>window.__xss=2</script>' }); eq(r.status, 201);
  eq((await q('select count(*)::int as n from guests'))[0].n >= before, true, 'guests table intact'); eq((await q(`select name from guests where email = 'evil@example.com'`))[0].name, evil.slice(0, 80));
});

await step('F01-E3 / X-LEAK the public booking API never exposes email, phone or staff notes', async () => {
  const s = await slotsFor(openDays[8], 2, null);
  const staffBooking = await staff(host.cookie, 'POST', '/api/staff/reservations', { name: 'Leak Test', phone: '611999111', email: 'leak@example.com', party: 2, startAt: s[8].slot_at, source: 'staff', staffNotes: 'SECRETO-INTERNO', notes: 'visible' });
  const tok = (await q('select public_token from reservations where id = $1', [staffBooking.data.id]))[0].public_token;
  const api = JSON.stringify((await pub(`/api/public/reservations/${tok}`)).data); ok(!/leak@example|611999111|SECRETO-INTERNO|staff_notes|guest_email|guest_phone/.test(api), 'api leak: ' + api);
  const page = await (await fetch(`${BASE}/b/${tok}`)).text(); ok(!/leak@example|611999111|SECRETO-INTERNO/.test(page), 'page leak');
});

await step('X-TOKEN booking tokens are 128-bit random, unique and not guessable', async () => {
  const toks = (await q('select public_token from reservations')).map(r => r.public_token); ok(toks.length > 15, 'enough tokens: ' + toks.length);
  ok(toks.every(t => /^[0-9a-f]{32}$/.test(t)), 'format'); eq(new Set(toks).size, toks.length, 'unique');
  const sorted = [...toks].sort(); const common = Math.max(...sorted.slice(1).map((t, i) => { let n = 0; while (t[n] === sorted[i][n]) n++; return n; })); ok(common < 6, 'no long shared prefixes (sequential ids): ' + common);
  for (let i = 0; i < 30; i++) eq((await pub(`/api/public/reservations/${crypto.randomBytes(16).toString('hex')}`)).status, 404);
});

await step('F12-E2 invalid open-dates, block and closure payloads are refused with 400', async () => {
  const d = openDays[9]; const base = { from: d, to: d, shifts: [{ name: 'Comida', weekdays: [1], first: '13:30', last: '16:20' }] };
  for (const [label, body] of [['weekday 9', { ...base, shifts: [{ ...base.shifts[0], weekdays: [9] }] }], ['last before first', { ...base, shifts: [{ ...base.shifts[0], first: '16:20', last: '13:30' }] }], ['5 shifts', { ...base, shifts: Array(5).fill(base.shifts[0]) }],
    ['to before from', { ...base, from: addD(d, 3) }], ['no shifts', { ...base, shifts: [] }], ['bad time', { ...base, shifts: [{ ...base.shifts[0], first: '25:99' }] }]]) eq((await staff(owner.cookie, 'POST', '/api/staff/open-dates', body)).status, 400, label);
  const tid = (await q(`select id from tables where name = 'P1'`))[0].id; const t0 = new Date(Date.now() + 86400000).toISOString();
  eq((await staff(host.cookie, 'POST', '/api/staff/blocks', { tables: [tid], from: t0, to: t0 })).status, 400, 'block to == from'); eq((await staff(host.cookie, 'POST', '/api/staff/blocks', { tables: ['nope'], from: t0, to: t0 })).status, 400, 'bad uuid');
  eq((await staff(host.cookie, 'POST', '/api/staff/closures', { from: addD(d, 2), to: d })).status, 400, 'closure to before from');
  eq((await staff(host.cookie, 'POST', '/api/staff/closures/preview', { from: 'x', to: 'y' })).status, 400, 'preview bad dates');
});

await step('F12-E1 blocked tables disappear from online slots; a closed day has no slots', async () => {
  const date = openDays[10]; const t4 = (await q(`select id from tables where name in ('P1','P3','P5','V1','V3','V5')`)).map(r => r.id);
  const before = await slotsFor(date, 4, Z['Terraza']); ok(before.length > 0, 'slots before'); const noon = before[5].slot_at;
  eq((await staff(host.cookie, 'POST', '/api/staff/blocks', { tables: t4, from: new Date(new Date(noon).getTime() - 3600_000).toISOString(), to: new Date(new Date(noon).getTime() + 7200_000).toISOString(), reason: 'e2e' })).status, 201);
  const after = await slotsFor(date, 4, Z['Terraza']); ok(!after.some(s => s.slot_at === noon), 'blocked time gone'); ok(after.length < before.length, 'fewer slots');
  const cl = await staff(host.cookie, 'POST', '/api/staff/closures', { from: openDays[11], to: openDays[11], reason: 'e2e cierre' }); eq(cl.status, 201);
  eq((await slotsFor(openDays[11], 2, null)).length, 0, 'closed day'); eq((await pub(`/api/public/venues/punta-cala/open-days?from=${openDays[11]}&to=${openDays[11]}`)).data.days[0].is_open, false);
  await staff(host.cookie, 'DELETE', `/api/staff/closures/${cl.data.id}`);
});

// ================================================================== AUTH / TENANCY
await step('F02-N2 every staff endpoint refuses requests without a session (401)', async () => {
  const gets = ['/api/staff/agenda', '/api/staff/followups', '/api/staff/plan', '/api/staff/exceptions'];
  const posts = ['/api/staff/reservations', '/api/staff/closures', '/api/staff/closures/preview', '/api/staff/open-dates', '/api/staff/blocks'];
  const id = '00000000-0000-0000-0000-000000000000';
  for (const p of gets) eq((await pub(p)).status, 401, p); for (const p of posts) eq((await pub(p, { method: 'POST', body: {} })).status, 401, p);
  for (const [m, p] of [['PATCH', `/api/staff/reservations/${id}`], ['POST', `/api/staff/reservations/${id}/assign`], ['DELETE', `/api/staff/closures/${id}`], ['DELETE', `/api/staff/blocks/${id}`], ['DELETE', `/api/staff/schedules/${id}`]]) eq((await pub(p, { method: m, body: {} })).status, 401, m + ' ' + p);
});

await step('F02-N2 tampered, garbage and expired session cookies are refused', async () => {
  const good = owner.cookie.split('=')[1]; const [body, mac] = good.split('.'); const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  const escalated = Buffer.from(JSON.stringify({ ...p, role: 'owner', name: 'X' })).toString('base64url') + '.' + mac;
  const hostTok = host.cookie.split('=')[1]; const hp = JSON.parse(Buffer.from(hostTok.split('.')[0], 'base64url').toString()); const hostEsc = Buffer.from(JSON.stringify({ ...hp, role: 'owner' })).toString('base64url') + '.' + hostTok.split('.')[1];
  for (const [label, tok] of [['escalated role', 'farito_session=' + hostEsc], ['garbage', 'farito_session=garbage'], ['empty mac', `farito_session=${body}.`], ['wrong secret', 'farito_session=' + forge({ ...p, exp: Math.floor(Date.now() / 1000) + 3600 }, 'x'.repeat(40))], ['expired', 'farito_session=' + forge({ ...p, exp: Math.floor(Date.now() / 1000) - 10 })]])
    eq((await staff(tok, 'GET', '/api/staff/agenda')).status, 401, label); void escalated;
  eq((await staff('farito_session=' + forge({ ...p, exp: Math.floor(Date.now() / 1000) + 3600 }), 'GET', '/api/staff/agenda')).status, 200, 'a correctly signed token works (control)');
});

await step('X-COOKIE the session cookie is HttpOnly and SameSite=Lax', async () => { ok(/HttpOnly/i.test(host.raw) && /SameSite=Lax/i.test(host.raw) && /Path=\//.test(host.raw), host.raw); });

await step('F12-N2 roles: host cannot open dates or remove openings; read-only staff can read but not write', async () => {
  const id = (await q(`insert into staff_members (org_id, name, role, pin_hash) select org_id, 'Prueba', 'staff', $1 from venues where slug = 'punta-cala' returning id`, [hashPin('2468')]))[0].id; void id;
  const ro = await login('Prueba', '2468'); eq(ro.status, 200);
  eq((await staff(ro.cookie, 'GET', '/api/staff/agenda')).status, 200, 'read ok'); eq((await staff(ro.cookie, 'POST', '/api/staff/reservations', { name: 'x', party: 2, startAt: new Date().toISOString() })).status, 403, 'staff cannot book');
  eq((await staff(ro.cookie, 'POST', '/api/staff/blocks', { tables: [], from: '', to: '' })).status, 403); eq((await staff(ro.cookie, 'POST', '/api/staff/closures', { from: openDays[0], to: openDays[0] })).status, 403);
  eq((await staff(host.cookie, 'POST', '/api/staff/open-dates', { from: openDays[0], to: openDays[0], shifts: [{ name: 'x', weekdays: [1], first: '13:30', last: '16:20' }] })).status, 403);
  eq((await staff(host.cookie, 'DELETE', '/api/staff/schedules/00000000-0000-0000-0000-000000000000')).status, 403);
  const page = await fetch(BASE + '/panel/ajustes', { headers: { cookie: host.cookie }, redirect: 'manual' }); ok([307, 308].includes(page.status) && /\/panel$/.test(page.headers.get('location') || ''), 'host is redirected away from Ajustes: ' + page.status);
});

await step('F02-N1 five wrong PINs lock the person; the correct PIN is refused while locked', async () => {
  await db.query(`insert into staff_members (org_id, name, role, pin_hash) select org_id, 'Bloqueo', 'host', $1 from venues where slug = 'punta-cala'`, [hashPin('1357')]);
  for (let i = 0; i < 5; i++) eq((await login('Bloqueo', '0000')).status, 401, 'wrong ' + i);
  eq((await login('Bloqueo', '1357')).status, 423, 'correct PIN while locked'); await db.query(`update staff_members set locked_until = null, failed_attempts = 0 where name = 'Bloqueo'`); eq((await login('Bloqueo', '1357')).status, 200, 'works after the lock ends');
});

await step('F02-N4 cross-origin writes are refused (login, logout, staff routes)', async () => {
  const evil = { Origin: 'https://evil.example' }; const staffId = host.id;
  eq((await pub('/api/auth/login', { method: 'POST', body: { staffId, pin: '6933' }, headers: evil })).status, 403); eq((await pub('/api/auth/logout', { method: 'POST', headers: evil })).status, 403);
  eq((await staff(host.cookie, 'POST', '/api/staff/closures', { from: openDays[0], to: openDays[0] }, evil)).status, 403); eq((await staff(host.cookie, 'POST', '/api/staff/reservations', { name: 'x' }, evil)).status, 403);
  eq((await staff(host.cookie, 'POST', '/api/staff/closures', { from: openDays[0], to: openDays[0], reason: 'same origin control' }, { Origin: BASE })).status, 201, 'same origin ok'); await db.query(`delete from venue_closures where reason = 'same origin control'`);
});

await step('F02-N3 a second venue\'s staff cannot read or change the first venue\'s data', async () => {
  const org2 = (await q(`insert into organizations (name, country) values ('Otro E2E', 'ES') returning id`))[0].id;
  await q(`insert into venues (org_id, name, slug, country, timezone, currency) values ($1, 'Otro', 'otro-e2e', 'ES', 'Europe/Madrid', 'EUR')`, [org2]);
  const sid = (await q(`insert into staff_members (org_id, name, role, pin_hash) values ($1, 'Otro Dueño', 'owner', $2) returning id`, [org2, hashPin('9999')]))[0].id;
  const c = 'farito_session=' + forge({ sid, org: org2, name: 'Otro Dueño', role: 'owner', exp: Math.floor(Date.now() / 1000) + 3600 });
  const r1 = (await q(`select id from reservations limit 1`))[0].id; const cl = (await staff(host.cookie, 'POST', '/api/staff/closures', { from: openDays[12], to: openDays[12], reason: 'tenant test' })).data.id;
  const tid = (await q(`select id from tables where name = 'P2'`))[0].id; const bl = await staff(host.cookie, 'POST', '/api/staff/blocks', { tables: [tid], from: new Date(Date.now() + 5 * 86400000).toISOString(), to: new Date(Date.now() + 5.1 * 86400000).toISOString(), reason: 'tenant' });
  const blId = (await q(`select id from table_blocks limit 1`))[0].id; void bl;
  const ag = await staff(c, 'GET', `/api/staff/agenda?date=${openDays[0]}`); eq(ag.status, 200); eq(ag.data.rows.length, 0, 'sees no reservations of the other venue');
  eq((await staff(c, 'GET', '/api/staff/plan')).data.tables.length, 0, 'plan empty'); eq((await staff(c, 'GET', '/api/staff/exceptions')).data.closures.length, 0, 'no closures visible');
  eq((await staff(c, 'PATCH', `/api/staff/reservations/${r1}`, { action: 'cancel' })).status, 404, 'cannot cancel foreign booking'); eq((await staff(c, 'POST', `/api/staff/reservations/${r1}/assign`, { tables: [tid] })).status, 404);
  await staff(c, 'DELETE', `/api/staff/closures/${cl}`); await staff(c, 'DELETE', `/api/staff/blocks/${blId}`);
  eq((await q('select count(*)::int as n from venue_closures where id = $1', [cl]))[0].n, 1, 'foreign closure survives'); eq((await q('select count(*)::int as n from table_blocks where id = $1', [blId]))[0].n, 1, 'foreign block survives');
  const foreignBlock = await staff(c, 'POST', '/api/staff/blocks', { tables: [tid], from: new Date(Date.now() + 9 * 86400000).toISOString(), to: new Date(Date.now() + 9.1 * 86400000).toISOString() }); ok([409, 422].includes(foreignBlock.status), 'cannot block foreign tables: ' + foreignBlock.status);
  eq((await staff(c, 'POST', '/api/staff/reservations', { name: 'Intruso', phone: '611000999', party: 2, startAt: new Date(Date.now() + 86400000).toISOString(), source: 'staff', tables: [tid] })).status >= 400, true, 'cannot book foreign tables');
  await staff(host.cookie, 'DELETE', `/api/staff/closures/${cl}`);
});

await step('F02-N1 PIN length rules: 4 to 8 digits accepted at sign-in, 3 and 9 digits refused; a 6-digit owner PIN works', async () => {
  const id = host.id; const post = pin => pub('/api/auth/login', { method: 'POST', body: { staffId: id, pin } });
  eq((await post('123')).status, 400, '3 digits'); eq((await post('123456789')).status, 400, '9 digits'); eq((await post('12ab')).status, 400, 'letters');
  eq((await login('Dueño', '471100')).status, 200, '6-digit owner PIN'); eq((await login('Dueño', '4711')).status, 401, 'old 4-digit PIN no longer valid');
});

await step('X-AUDIT every manual change is attributed to the person who made it', async () => {
  const d = openDays[12]; const cl = await staff(owner.cookie, 'POST', '/api/staff/closures', { from: d, to: d, reason: 'audit owner' }); eq(cl.status, 201);
  const tid = (await q(`select id from tables where name = 'P4'`))[0].id; const t0 = Date.now() + 20 * 86400000;
  const bl = await staff(host.cookie, 'POST', '/api/staff/blocks', { tables: [tid], from: new Date(t0).toISOString(), to: new Date(t0 + 3600_000).toISOString(), reason: 'audit host' }); eq(bl.status, 201);
  const a = await q(`select entity, action, actor_id from audit_log where (entity = 'venue_closures' and diff->>'reason' = 'audit owner') or (entity = 'table_blocks' and diff->>'reason' = 'audit host') order by at`);
  eq(a.length, 2, 'two audit rows'); eq(a.find(x => x.entity === 'venue_closures').actor_id, owner.id, 'closure by owner'); eq(a.find(x => x.entity === 'table_blocks').actor_id, host.id, 'block by host');
  const res = (await q(`select actor_id from audit_log where entity = 'reservations' and action = 'INSERT' and diff->>'source' = 'phone' limit 1`)); void res;
  await staff(owner.cookie, 'DELETE', `/api/staff/closures/${cl.data.id}`); await q(`delete from table_blocks where reason = 'audit host'`);
  const dl = await q(`select actor_id from audit_log where entity = 'venue_closures' and action = 'DELETE' order by at desc limit 1`); eq(dl[0].actor_id, owner.id, 'deletion is attributed too');
});

await step('OPS /api/health is public for liveness and detailed only with the secret', async () => {
  const pubH = await pub('/api/health'); eq(pubH.status, 200); eq(pubH.data.ok, true); ok(!('warnings' in pubH.data), 'public answer has no configuration details');
  const det = await pub('/api/health', { headers: { Authorization: 'Bearer ' + (env.CRON_SECRET || 'dev-cron-secret') } }); eq(det.status, 200); ok(Array.isArray(det.data.warnings), 'warnings list'); ok(JSON.stringify(det.data).indexOf(SECRET) === -1, 'no secret values');
});

await step('OPS privacy page exists in 4 languages, is linked from the booking form and from the venue page', async () => {
  for (const [l, h] of [['es', 'Política de privacidad'], ['en', 'Privacy policy'], ['fr', 'Politique de confidentialité'], ['de', 'Datenschutzerklärung']]) { const r = await fetch(`${BASE}/privacidad?lang=${l}`); eq(r.status, 200, l); ok((await r.text()).includes(h), 'title ' + l); }
  ok((await (await fetch(`${BASE}/r/punta-cala`)).text()).includes('/privacidad'), 'link on the venue page');
});

await step('OPS pausing the venue: guests see a notice and cannot book; staff keep their agenda; resuming restores everything', async () => {
  await db.query(`update venues set status = 'paused' where slug = 'punta-cala'`);
  try {
    const page = await (await fetch(`${BASE}/r/punta-cala`)).text(); ok(page.includes('no aceptamos reservas online') && !page.includes('/reservar'), 'public page shows the notice and no book button');
    eq((await slotsFor(openDays[0], 2, null)).length, 0, 'no slots while paused'); const r = await book({ startAt: new Date(Date.now() + 5 * 86400000).toISOString(), party: 2, name: 'Pausa', email: 'pausa@example.com' }); ok([409, 422].includes(r.status), 'booking refused: ' + r.status);
    eq((await staff(host.cookie, 'GET', '/api/staff/agenda')).status, 200, 'staff agenda still works');
  } finally { await db.query(`update venues set status = 'active' where slug = 'punta-cala'`); }
  ok((await slotsFor(openDays[0], 2, null)).length > 0, 'slots are back');
});

await step('X-LEAK /api/auth/staff exposes first names only', async () => { const s = (await pub('/api/auth/staff')).data.staff; ok(s.every(x => Object.keys(x).sort().join() === 'id,name'), JSON.stringify(s)); });

await step('X-SEC-HDR responses carry anti-clickjacking and anti-sniffing headers', async () => {
  for (const p of ['/entrar', '/r/punta-cala', '/panel']) {
    const r = await fetch(BASE + p, { redirect: 'manual' }); const h = r.headers; const csp = h.get('content-security-policy') || '';
    ok(/frame-ancestors/.test(csp) || /DENY|SAMEORIGIN/i.test(h.get('x-frame-options') || ''), `${p}: no clickjacking protection`); eq(h.get('x-content-type-options'), 'nosniff', p + ' nosniff'); ok(!!h.get('referrer-policy'), p + ' referrer-policy');
  }
});

// ================================================================== UI: resilience, keyboard, a11y, layout
const browser = await chromium.launch();
async function newPage(w = 390, h = 844, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'es-ES', timezoneId: 'Europe/Madrid', ...extra }); const page = await ctx.newPage();
  page.on('response', r => { if (r.status() >= 500) bugs5xx.push(`UI ${r.request().method()} ${r.url()} -> ${r.status()}`); });
  page.on('console', m => { if (m.type() === 'error' && !/favicon|status of (401|409|422|429)|net::ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(m.text())) consoleErrors.push(m.text()); }); page.on('pageerror', e => consoleErrors.push(e.message));
  return { ctx, page };
}
async function pickDate(page, date) {
  const [y, m] = date.split('-').map(Number); const want = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, 15, 12)));
  for (let i = 0; i < 4; i++) { if ((await page.locator('.cal-head h3').innerText()).toLowerCase() === want.toLowerCase()) break; await page.getByRole('button', { name: 'Mes siguiente' }).click(); }
  await page.locator('.cal-day', { hasText: new RegExp(`^${Number(date.slice(8))}$`) }).click();
}
async function toDetails(page, date, party = 2, slotText = null) {
  await page.goto(BASE + '/r/punta-cala/reservar?lang=es'); for (let i = 2; i < party; i++) await page.getByRole('button', { name: '+' }).click(); await pickDate(page, date); await page.locator('.slot').first().waitFor();
  await (slotText ? page.locator('.slot', { hasText: slotText }).first() : page.locator('.slot:not(:disabled)').first()).click(); await page.getByRole('button', { name: /Continuar con/ }).click(); await page.getByRole('heading', { name: 'Tus datos' }).waitFor();
}
const fill = async (page, name, email) => { await page.getByLabel('Nombre', { exact: true }).fill(name); await page.getByLabel('Email').fill(email); };

await step('F01-E8 double click on Confirmar creates one booking', async () => {
  const { ctx, page } = await newPage(); await toDetails(page, openDays[13], 2, '14:00'); await fill(page, 'Doble Click', 'dclick@example.com');
  await page.getByRole('button', { name: 'Confirmar reserva' }).dblclick(); await page.waitForURL(/\/b\//); await sleep(500);
  eq((await q(`select count(*)::int as n from reservations r join guests g on g.id = r.guest_id where g.email = 'dclick@example.com'`))[0].n, 1); await ctx.close();
});

await step('F01-E8 two tabs choose the last table for 10 people: one confirms, the other is told the time was taken', async () => {
  const date = openDays[14]; const A = await newPage(); const B = await newPage();
  await toDetails(A.page, date, 10, '14:00'); await toDetails(B.page, date, 10, '14:00');
  await fill(A.page, 'Tab A', 'taba@example.com'); await fill(B.page, 'Tab B', 'tabb@example.com');
  await Promise.all([A.page.getByRole('button', { name: /Confirmar reserva|Enviar solicitud/ }).click(), B.page.getByRole('button', { name: /Confirmar reserva|Enviar solicitud/ }).click()]); await sleep(2000);
  const urls = [A.page.url(), B.page.url()]; const wins = urls.filter(u => /\/b\//.test(u)).length;
  // party of 10 is NOT a large party (over 10 only), so exactly one gets S8; the other sees the slot-taken message
  eq(wins, 1, 'one confirmation: ' + urls.join(' | ')); const loser = /\/b\//.test(urls[0]) ? B.page : A.page; ok(await loser.getByText('Esa hora acaba de completarse').isVisible(), 'loser sees the message'); await A.ctx.close(); await B.ctx.close();
});

await step('F01-E8 offline submit shows an error, then the retry succeeds with one booking', async () => {
  const { ctx, page } = await newPage(); await toDetails(page, openDays[15], 2, '15:00'); await fill(page, 'Sin Red', 'offline@example.com');
  await ctx.setOffline(true); await page.getByRole('button', { name: 'Confirmar reserva' }).click(); await page.getByText('No hemos podido guardar la reserva').waitFor(); ok(page.url().includes('/reservar'), 'stays on the form');
  await ctx.setOffline(false); await page.getByRole('button', { name: 'Confirmar reserva' }).click(); await page.waitForURL(/\/b\//);
  eq((await q(`select count(*)::int as n from reservations r join guests g on g.id = r.guest_id where g.email = 'offline@example.com'`))[0].n, 1); await ctx.close();
});

await step('F01-E8 slow slots API shows a loading message, then the times; refresh mid-flow does not break', async () => {
  const { ctx, page } = await newPage(); await page.route('**/slots**', async r => { await sleep(2500); await r.continue(); });
  await page.goto(BASE + '/r/punta-cala/reservar'); await pickDate(page, openDays[16]); await page.getByText('Buscando horas libres').waitFor(); await page.locator('.slot').first().waitFor({ timeout: 10_000 });
  await page.reload(); await page.getByText('¿Cuántos sois?').waitFor(); ok(!(await page.locator('.slot').count()), 'a refresh restarts at step 1 (state is not persisted)'); await ctx.close();
});

await step('F01-E9 keyboard only: Tab to a day, Enter, Tab to a time, Space, reach the details step', async () => {
  const { ctx, page } = await newPage(); await page.goto(BASE + '/r/punta-cala/reservar'); await page.locator('.cal-day:not(:disabled)').first().waitFor();
  await page.locator('.cal-day:not(:disabled)').first().focus(); await page.keyboard.press('Enter'); await page.locator('.slot').first().waitFor();
  let guard = 0; while (!(await page.evaluate(() => document.activeElement?.classList.contains('slot'))) && guard++ < 60) await page.keyboard.press('Tab');
  ok(guard < 60, 'a time slot is reachable with Tab'); await page.keyboard.press('Space'); guard = 0;
  while (!(await page.evaluate(() => /Continuar con/.test(document.activeElement?.textContent || ''))) && guard++ < 60) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); await page.getByRole('heading', { name: 'Tus datos' }).waitFor(); ok(await page.evaluate(() => document.activeElement?.tagName === 'H2'), 'focus moves to the step heading'); await ctx.close();
});

await step('F02-N2 expired session in the browser sends the staff back to the sign-in page', async () => {
  const { ctx, page } = await newPage(); await page.goto(BASE + '/entrar'); await page.getByRole('button', { name: 'Anfitrión' }).click(); for (const d of '6933') await page.getByRole('button', { name: d, exact: true }).click(); await page.getByRole('button', { name: 'Entrar' }).click(); await page.waitForURL(/\/panel$/);
  await page.locator('.res, .empty').first().waitFor(); await ctx.clearCookies(); await page.getByRole('button', { name: 'Hoy' }).click().catch(() => {}); await page.waitForURL(/\/entrar/, { timeout: 25_000 }); await ctx.close();
});

await step('F02-E3 XSS-looking guest data renders as text in the agenda (no script runs)', async () => {
  const { ctx, page } = await newPage(); await page.goto(BASE + '/entrar'); await page.getByRole('button', { name: 'Anfitrión' }).click(); for (const d of '6933') await page.getByRole('button', { name: d, exact: true }).click(); await page.getByRole('button', { name: 'Entrar' }).click(); await page.waitForURL(/\/panel$/);
  const d = (await q(`select to_char(r.start_at at time zone 'Europe/Madrid','YYYY-MM-DD') as d from reservations r join guests g on g.id = r.guest_id where g.email = 'evil@example.com'`))[0].d;
  await page.locator('input[type=date]').fill(d); await page.locator('.res', { hasText: 'Robert' }).waitFor(); eq(await page.evaluate(() => window.__xss), undefined, 'no script executed'); ok(await page.locator('.res', { hasText: '<img src=x' }).count() === 1, 'tag shown as text'); await ctx.close();
});

// ---- accessibility (axe) on every screen, light and dark, phone and desktop
const axeSrc = fs.readFileSync(AXE, 'utf8');
async function axeScan(page, label) {
  await page.evaluate(axeSrc); const r = await page.evaluate(async () => await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
  return r.violations.map(v => ({ page: label, id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0].target.join(' ').slice(0, 90), help: v.help }));
}
const axeFindings = [];
await step('X-A11Y axe scan of guest screens (390 and 1440, light and dark)', async () => {
  const tok = (await q(`select public_token from reservations where status = 'confirmed' limit 1`))[0].public_token; const reqTok = (await q(`select public_token from reservations where needs_followup limit 1`))[0].public_token;
  for (const [w, scheme] of [[390, 'light'], [1440, 'light'], [390, 'dark']]) {
    const { ctx, page } = await newPage(w, 900, { colorScheme: scheme }); const tag = `${w}/${scheme}`;
    for (const [name, url] of [['S01', '/r/punta-cala'], ['S05 confirmed', `/b/${tok}`], ['S05 request', `/b/${reqTok}`], ['S05 not found', '/b/' + '0'.repeat(32)]]) { await page.goto(BASE + url); axeFindings.push(...await axeScan(page, `${name} ${tag}`)); }
    await toDetails(page, openDays[17], 2); await page.goto(BASE + '/r/punta-cala/reservar'); await pickDate(page, openDays[17]); await page.locator('.slot').first().waitFor(); axeFindings.push(...await axeScan(page, `S02 ${tag}`));
    await page.locator('.slot:not(:disabled)').first().click(); await page.getByRole('button', { name: /Continuar con/ }).click(); await page.getByRole('heading', { name: 'Tus datos' }).waitFor(); axeFindings.push(...await axeScan(page, `S03 ${tag}`));
    await ctx.close();
  }
});
await step('X-A11Y axe scan of staff screens (390 and 1440, light and dark)', async () => {
  for (const [w, scheme] of [[390, 'light'], [1440, 'light'], [390, 'dark']]) {
    const { ctx, page } = await newPage(w, 900, { colorScheme: scheme }); const tag = `${w}/${scheme}`; await page.goto(BASE + '/entrar'); axeFindings.push(...await axeScan(page, `S11 names ${tag}`));
    await page.getByRole('button', { name: 'Dueño' }).click(); axeFindings.push(...await axeScan(page, `S11 pin ${tag}`)); for (const d of '471100') await page.getByRole('button', { name: d, exact: true }).click(); await page.getByRole('button', { name: 'Entrar' }).click(); await page.waitForURL(/\/panel$/);
    await page.locator('.res, .empty').first().waitFor(); axeFindings.push(...await axeScan(page, `S12 ${tag}`));
    const dRow = (await q(`select to_char(start_at at time zone 'Europe/Madrid','YYYY-MM-DD') as d from reservations where status = 'confirmed' order by start_at limit 1`))[0].d; await page.locator('input[type=date]').fill(dRow); await page.locator('.res').first().waitFor(); await page.locator('.res .row-main').first().click(); axeFindings.push(...await axeScan(page, `S12 expanded ${tag}`));
    for (const [name, url, wait] of [['S13', '/panel/nueva', 'form'], ['S14', '/panel/plano', '[data-table]'], ['Solicitudes', '/panel/solicitudes', 'h1'], ['Ajustes', '/panel/ajustes', 'h1']]) { await page.goto(BASE + url); await page.locator(wait).first().waitFor(); axeFindings.push(...await axeScan(page, `${name} ${tag}`)); }
    await page.goto(BASE + '/panel/nueva'); await page.getByRole('button', { name: 'Elegir en el plano' }).click(); await page.locator('[data-table]').first().waitFor(); axeFindings.push(...await axeScan(page, `S13 plan ${tag}`));
    await page.goto(BASE + '/panel/gestion'); for (const b of [/Abrir fechas/, /Cerrar fechas/, /Bloquear mesas/, /Bloquear zona/]) { await page.getByRole('button', { name: b }).first().click(); await page.locator('.sheet-panel').waitFor(); await sleep(300); axeFindings.push(...await axeScan(page, `Gestión ${b.source} ${tag}`)); await page.getByRole('button', { name: b }).first().click(); }
    await ctx.close();
  }
});
await step('X-A11Y no serious or critical WCAG A/AA violations', async () => {
  const bad = axeFindings.filter(f => ['serious', 'critical'].includes(f.impact)); const byId = {}; for (const f of bad) (byId[f.id] ??= []).push(f);
  const lines = Object.entries(byId).map(([id, fs]) => `${id} (${fs[0].impact}) x${fs.length} pages, e.g. ${fs[0].page}: ${fs[0].sample} - ${fs[0].help}`); fs.writeFileSync(new URL('../../../axe-report.json', import.meta.url), JSON.stringify(axeFindings, null, 1));
  eq(lines.length, 0, '\n' + lines.join('\n'));
});

await step('X-LAYOUT no horizontal scroll at 320, 390, 768 and 1440 on any screen', async () => {
  const bad = []; const tok = (await q(`select public_token from reservations where status = 'confirmed' limit 1`))[0].public_token;
  for (const w of [320, 390, 768, 1440]) {
    const { ctx, page } = await newPage(w, 900);
    for (const u of ['/r/punta-cala', '/r/punta-cala/reservar', `/b/${tok}`, '/entrar']) { await page.goto(BASE + u); await sleep(150); const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 0) bad.push(`${u} @${w}: +${o}px`); }
    await page.goto(BASE + '/entrar'); await page.getByRole('button', { name: 'Dueño' }).click(); for (const d of '471100') await page.getByRole('button', { name: d, exact: true }).click(); await page.getByRole('button', { name: 'Entrar' }).click(); await page.waitForURL(/\/panel$/);
    for (const u of ['/panel', '/panel/plano', '/panel/nueva', '/panel/gestion', '/panel/solicitudes', '/panel/ajustes', '/panel/espera', '/panel/estadisticas', '/panel/carta', '/panel/mas']) { await page.goto(BASE + u); await sleep(500); const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 0) bad.push(`${u} @${w}: +${o}px`); }
    await ctx.close();
  }
  eq(bad, [], 'overflowing pages');
});
await browser.close();

// ================================================================== RATE LIMITS (last)
await step('F01-N2 booking rate limit holds even when X-Forwarded-For is spoofed on the left', async () => {
  const slot = (await slotsFor(openDays[18], 2, null))[0].slot_at; const codes = [];
  for (let i = 0; i < 14; i++) codes.push((await book({ startAt: slot, party: 2, name: 'Limite ' + i, email: `lim${i}@example.com` }, { ip: `6.6.6.${i}, 203.0.113.7` })).status);
  ok(codes.includes(429), 'never limited: ' + codes.join(','));
});
await step('F01-N2 login is rate limited per client (13th attempt in 10 minutes is refused)', async () => {
  const codes = []; for (let i = 0; i < 14; i++) { const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { ...J, 'x-forwarded-for': '198.51.100.9' }, body: JSON.stringify({ staffId: host.id, pin: '0001' }) }); codes.push(r.status); }
  ok(codes.includes(429), 'codes ' + codes.join(','));
});

await step('X-5XX no response with status 500 or above in any test', async () => { eq(bugs5xx, [], 'server errors'); });
await step('X-5XX no console errors in any browser test', async () => { eq(consoleErrors, [], 'console errors'); });

await db.query(`delete from organizations where name = 'Otro E2E'`); await db.query(`delete from staff_members where name in ('Prueba','Bloqueo')`); await db.query('update staff_members set failed_attempts = 0, locked_until = null'); await db.end();
const failed = results.filter(r => !r[0]); console.log(`\n${results.length - failed.length}/${results.length} steps passed`); process.exit(failed.length ? 1 : 0);
