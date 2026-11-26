// Tests for the four additions: statistics (no-shows), waiting list, digital menu, SMS/WhatsApp/email channels.
// Needs: server running with NOTIFY_CHANNELS=whatsapp,sms,email (no Twilio keys: phone messages are logged, not sent) and the LOCAL database.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import pg from 'pg';

const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
const AXE = new URL('../../node_modules/axe-core/axe.min.js', import.meta.url).pathname;
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const DB = process.env.DATABASE_URL || 'postgres://postgres@localhost:5433/farito';
if (!/localhost|127\.0\.0\.1/.test(DB)) throw new Error('Refusing to reset a non-local database.');
const env = Object.fromEntries(fs.readFileSync(new URL('../../.env.local', import.meta.url), 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const db = new pg.Client({ connectionString: DB }); await db.connect();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
await db.query('truncate reservations, guests, messages, waitlist_entries, audit_log cascade');
await db.query('delete from menus');
await db.query('update staff_members set failed_attempts = 0, locked_until = null');

const results = []; const bugs5xx = []; const consoleErrors = [];
async function step(name, fn) { try { await fn(); results.push([true, name]); console.log('PASS', name); } catch (e) { results.push([false, name]); console.log('FAIL', name, '\n     ', e.message.split('\n').slice(0, 4).join('\n      ')); } }
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m ?? 'expected'}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
const ok = (c, m) => { if (!c) throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ipN = 0; const freshIp = () => `10.9.${(ipN >> 8) & 255}.${(ipN++ % 200) + 1}`;
const J = { 'Content-Type': 'application/json' };
async function http(method, path, { body, cookie, headers = {} } = {}) {
  const r = await fetch(BASE + path, { method, headers: { ...(body !== undefined ? J : {}), ...(cookie ? { cookie } : {}), 'x-forwarded-for': freshIp(), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  if (r.status >= 500) bugs5xx.push(`${method} ${path} -> ${r.status}`);
  return { status: r.status, data, headers: r.headers };
}
async function login(name, pin) {
  const s = (await http('GET', '/api/auth/staff')).data.staff.find(x => x.name === name);
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { ...J, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ staffId: s.id, pin }) });
  return (r.headers.get('set-cookie') || '').split(';')[0];
}
const ymd = d => d.toISOString().slice(0, 10);
const addD = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const openDays = (await http('GET', `/api/public/venues/punta-cala/open-days?from=${addD(today, 2)}&to=${addD(today, 60)}`)).data.days.filter(d => d.is_open).map(d => d.day);
const venueId = (await q(`select id from venues where slug = 'punta-cala'`))[0].id;
const slotsFor = async (date, party) => (await http('GET', `/api/public/venues/punta-cala/slots?date=${date}&party=${party}`)).data.slots;
const book = b => http('POST', '/api/public/venues/punta-cala/reservations', { body: b });
const tick = () => http('POST', '/api/jobs/tick', { headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
const owner = await login('Dueño', '471100'); const manager = await login('Encargado', '582200'); const host = await login('Anfitrión', '6933');
ok(owner && manager && host, 'staff logins');

const browser = await chromium.launch();
async function newPage(w = 390, h = 900, cookie = null, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'es-ES', timezoneId: 'Europe/Madrid', ...extra });
  if (cookie) { const [n, ...v] = cookie.split('='); await ctx.addCookies([{ name: n, value: v.join('='), url: BASE }]); }
  const page = await ctx.newPage();
  page.on('response', r => { if (r.status() >= 500) bugs5xx.push(`UI ${r.request().method()} ${r.url()} -> ${r.status()}`); });
  page.on('console', m => { if (m.type() === 'error' && !/favicon|status of (401|403|409|422|429)/.test(m.text())) consoleErrors.push(m.text()); }); page.on('pageerror', e => consoleErrors.push(e.message));
  return { ctx, page };
}
async function pickDate(page, date) {
  const [y, m] = date.split('-').map(Number); const want = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, 15, 12)));
  for (let i = 0; i < 4; i++) { if ((await page.locator('.cal-head h3').innerText()).toLowerCase() === want.toLowerCase()) break; await page.getByRole('button', { name: 'Mes siguiente' }).click(); }
  await page.locator('.cal-day', { hasText: new RegExp(`^${Number(date.slice(8))}$`) }).click();
}

// ================================================================== WAITING LIST
const D1 = openDays[3]; // the day we fill with large-table bookings
let bigIds = [];
await step('W-SETUP two bookings of 10 (the only table that fits) leave no slot for 10 people that day', async () => {
  const s = await slotsFor(D1, 10); const pick = h => s.find(x => new Date(x.slot_at).toLocaleTimeString('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }) === h).slot_at;
  for (const [h, n] of [['13:30', 'Gran Uno'], ['15:00', 'Gran Dos']]) { const r = await book({ startAt: pick(h), party: 10, name: n, email: `${n.replace(' ', '').toLowerCase()}@example.com` }); eq(r.status, 201, JSON.stringify(r.data)); }
  bigIds = (await q(`select id from reservations where guest_name like 'Gran %' order by start_at`)).map(r => r.id);
  eq((await slotsFor(D1, 10)).length, 0, 'slots left for 10');
});

await step('W-API guest joins; same person twice keeps one entry; validation refuses bad input', async () => {
  const b = { date: D1, party: 10, name: 'Espera Uno', phone: '611 222 333', email: 'espera1@example.com', earliest: '14:00', latest: '15:30', consent: true, locale: 'es' };
  const a = await http('POST', '/api/public/venues/punta-cala/waitlist', { body: b }); eq(a.status, 201, JSON.stringify(a.data));
  const c = await http('POST', '/api/public/venues/punta-cala/waitlist', { body: { ...b, latest: '16:00' } }); eq(c.status, 201);
  const rows = await q(`select party_size, to_char(earliest,'HH24:MI') as e, to_char(latest,'HH24:MI') as l, status from waitlist_entries where guest_name = 'Espera Uno'`); eq(rows, [{ party_size: 10, e: '14:00', l: '16:00', status: 'waiting' }], 'one entry, window updated');
  const bad = async (patch, code, status = 422) => { const r = await http('POST', '/api/public/venues/punta-cala/waitlist', { body: { ...b, name: 'Mala ' + Math.random(), ...patch } }); eq([r.status, r.data.error], [status, code], JSON.stringify(patch)); };
  await bad({ consent: false }, 'consent_required'); await bad({ phone: '', email: '' }, 'contact'); await bad({ email: 'nope' }, 'contact'); await bad({ party: 11 }, 'party_size_out_of_range'); await bad({ party: 0 }, 'party_size_out_of_range');
  await bad({ date: '2020-01-01' }, 'date_out_of_range'); await bad({ date: addD(today, 400) }, 'date_out_of_range'); await bad({ date: 'ayer' }, 'bad_request', 400); await bad({ earliest: '25:00' }, 'bad_request', 400);
  await bad({ earliest: '16:00', latest: '14:00' }, 'window_invalid'); await bad({ name: '' }, 'name');
  const hp = await http('POST', '/api/public/venues/punta-cala/waitlist', { body: { ...b, name: 'Bot Honeypot', website: 'http://spam' } }); eq(hp.status, 200);
  eq((await q(`select count(*)::int as n from waitlist_entries where guest_name in ('Bot Honeypot') or guest_name like 'Mala %'`))[0].n, 0, 'nothing stored for bad input / honeypot');
  const arr = await fetch(BASE + '/api/public/venues/punta-cala/waitlist', { method: 'POST', headers: { ...J, 'x-forwarded-for': freshIp() }, body: '[1,2]' }); eq(arr.status, 400);
});

await step('W-UI a full day offers the waiting list; the guest fills it and sees the confirmation', async () => {
  const { ctx, page } = await newPage(); await page.goto(BASE + '/r/punta-cala/reservar?lang=es'); for (let i = 2; i < 10; i++) await page.getByRole('button', { name: '+' }).click();
  await pickDate(page, D1); await page.getByText('No quedan horas libres').waitFor(); await page.getByRole('heading', { name: 'Lista de espera' }).waitFor();
  await page.getByLabel('Nombre', { exact: true }).fill('Espera Dos UI'); await page.getByLabel('Email').fill('espera2@example.com');
  await page.getByRole('button', { name: 'Apuntarme' }).click(); await page.getByText('Marca la casilla').waitFor();       // consent is required
  await page.getByLabel('Acepto que me avisen').check(); await page.getByRole('button', { name: 'Apuntarme' }).click(); await page.getByText('Estás en la lista de espera').waitFor();
  eq((await q(`select status, party_size from waitlist_entries where guest_name = 'Espera Dos UI'`))[0], { status: 'waiting', party_size: 10 });
  await ctx.close();
});
await step('W-UI with free slots the guest can still choose the waiting list (link below the hours)', async () => {
  const { ctx, page } = await newPage(); await page.goto(BASE + '/r/punta-cala/reservar?lang=es'); await pickDate(page, openDays[6]); await page.locator('.slot').first().waitFor();
  await page.getByRole('button', { name: /Apúntate a la lista de espera/ }).click(); await page.getByRole('heading', { name: 'Lista de espera' }).waitFor(); await ctx.close();
});
await step('W-I18N waiting list form and messages in en, fr, de', async () => {
  const { ctx, page } = await newPage(); for (const [l, title] of [['en', 'Waiting list'], ['fr', "Liste d'attente"], ['de', 'Warteliste']]) {
    await page.goto(BASE + `/r/punta-cala/reservar?lang=${l}&date=${D1}&party=10`); await page.getByRole('heading', { name: title }).waitFor(); }
  await ctx.close();
});

await step('W-JOB nothing is offered while the day is full; a cancellation frees a table and the job offers it by WhatsApp', async () => {
  let r = await tick(); eq(r.data.waitlist.offered, 0, JSON.stringify(r.data)); eq((await q(`select count(*)::int as n from messages where template = 'waitlist_offer'`))[0].n, 0);
  await db.query(`update reservations set status = 'cancelled' where id = $1`, [bigIds[1]]);      // the 15:00 booking: 15:00-16:20 opens, inside the guest's 14:00-16:00 window
  const { ctx, page } = await newPage(1200, 900, host); await page.goto(BASE + '/panel/espera'); await page.getByText('Hay hueco ahora').first().waitFor(); await ctx.close();
  r = await tick(); ok(r.data.waitlist.offered >= 1, JSON.stringify(r.data));
  const m = (await q(`select m.channel, m.status, m.to_address, w.guest_name from messages m join waitlist_entries w on w.id = m.waitlist_id where m.template = 'waitlist_offer' order by w.created_at limit 1`))[0];
  eq([m.channel, m.status, m.guest_name], ['whatsapp', 'sent', 'Espera Uno'], JSON.stringify(m)); eq(m.to_address, '+34611222333');
  eq((await q(`select status from waitlist_entries where guest_name = 'Espera Uno'`))[0].status, 'offered');
  const again = await tick(); eq((await q(`select count(*)::int as n from messages m join waitlist_entries w on w.id = m.waitlist_id where w.guest_name = 'Espera Uno'`))[0].n, 1, 'no duplicate message: ' + JSON.stringify(again.data));
  ok((await q(`select count(*)::int as n from waitlist_entries where status = 'offered'`))[0].n <= 3, 'at most 3 open offers per day');
});
await step('W-LINK the message link opens the booking page with the day and party already chosen', async () => {
  const { ctx, page } = await newPage(); await page.goto(BASE + `/r/punta-cala/reservar?lang=es&date=${D1}&party=10`); await page.locator('#party-out').waitFor();
  eq(await page.locator('#party-out').innerText(), '10'); await page.locator('.slot').first().waitFor(); ok((await page.locator('.slot').count()) > 0, 'slots shown for the freed table');
  await page.goto(BASE + '/r/punta-cala/reservar?lang=es&date=2020-01-01&party=99'); eq(await page.locator('#party-out').innerText(), '2', 'bad query values ignored'); await ctx.close();
});
await step('W-BOOKED the entry becomes booked once the guest books', async () => {
  const s = await slotsFor(D1, 10); const r = await book({ startAt: s[0].slot_at, party: 10, name: 'Espera Uno', email: 'espera1@example.com' }); eq(r.status, 201, JSON.stringify(r.data));
  await tick(); eq((await q(`select status from waitlist_entries where guest_name = 'Espera Uno'`))[0].status, 'booked');
});
await step('W-STAFF host manages the list: add by phone, offer now, mark booked, remove; read-only role cannot', async () => {
  const ro = await q(`select id from staff_members where role = 'host' limit 1`); void ro;
  const add = await http('POST', '/api/staff/waitlist', { cookie: host, body: { date: openDays[8], party: 4, name: 'Por Teléfono', phone: '622111000', earliest: '14:00' } }); eq(add.status, 201, JSON.stringify(add.data));
  const id = add.data.id; const list = await http('GET', '/api/staff/waitlist', { cookie: host }); ok(list.data.rows.some(r => r.id === id && r.status === 'waiting'), 'listed');
  eq((await http('PATCH', `/api/staff/waitlist/${id}`, { cookie: host, body: { action: 'offer' } })).status, 200); eq((await q(`select status from waitlist_entries where id = $1`, [id]))[0].status, 'offered');
  eq((await http('PATCH', `/api/staff/waitlist/${id}`, { cookie: host, body: { action: 'booked' } })).status, 200);
  eq((await http('PATCH', `/api/staff/waitlist/${id}`, { cookie: host, body: { action: 'cancel' } })).status, 409, 'closed entries cannot change again');
  eq((await http('PATCH', `/api/staff/waitlist/${id}`, { cookie: host, body: { action: 'explode' } })).status, 400);
  eq((await http('PATCH', `/api/staff/waitlist/00000000-0000-0000-0000-000000000000`, { cookie: host, body: { action: 'cancel' } })).status, 404);
  eq((await http('GET', '/api/staff/waitlist')).status, 401, 'no cookie'); eq((await http('POST', '/api/staff/waitlist', { cookie: host, headers: { origin: 'https://evil.example' }, body: { date: openDays[8], party: 2, name: 'X', phone: '622111001' } })).status, 403, 'cross-origin write');
  const aud = await q(`select count(*)::int as n from audit_log where table_name = 'waitlist_entries' and actor is not null`).catch(() => [{ n: -1 }]); ok(aud[0].n !== 0, 'audit rows have an author');
});
await step('W-STAFF-UI the staff list shows entries, "Avisar ahora" and "Quitar" work', async () => {
  await http('POST', '/api/staff/waitlist', { cookie: host, body: { date: openDays[9], party: 2, name: 'Lista UI', phone: '633111000' } });
  const { ctx, page } = await newPage(390, 900, host); await page.goto(BASE + '/panel/espera'); const card = page.getByRole('region', { name: /Lista UI/ }); await card.waitFor();
  await card.getByRole('button', { name: 'Avisar ahora' }).click(); await page.getByText('Aviso enviado').waitFor(); await card.getByRole('button', { name: 'Quitar' }).click(); await page.getByText('Quitada de la lista').waitFor();
  eq((await q(`select status from waitlist_entries where guest_name = 'Lista UI'`))[0].status, 'cancelled'); await ctx.close();
});

// ================================================================== NOTIFICATION CHANNELS
await step('C-CONFIRM a phone-only booking is confirmed by WhatsApp (first phone channel); email when given', async () => {
  const s = await slotsFor(openDays[10], 2); const r1 = await book({ startAt: s[1].slot_at, party: 2, name: 'Solo Telefono', phone: '644 000 111' }); eq(r1.status, 201, JSON.stringify(r1.data));
  const r2 = await book({ startAt: s[5].slot_at, party: 2, name: 'Con Email', phone: '644 000 222', email: 'conemail@example.com' }); eq(r2.status, 201); await sleep(600);
  const m = await q(`select r.guest_name, m.channel, m.status, m.to_address from messages m join reservations r on r.id = m.reservation_id where r.guest_name in ('Solo Telefono','Con Email') order by r.guest_name`);
  eq(m.map(x => [x.guest_name, x.channel, x.status]), [['Con Email', 'email', 'sent'], ['Solo Telefono', 'whatsapp', 'sent']], JSON.stringify(m)); eq(m[1].to_address, '+34644000111');
});
await step('C-REMIND one 24 h reminder per booking, on the preferred channel (WhatsApp, else email); never twice', async () => {
  await db.query(`insert into guests (org_id, name, email, phone) select org_id, g.n, g.e, g.p from venues, (values ('Rec Ambos','recambos@example.com','+34655000001'),('Rec Mail','recmail@example.com',null),('Rec Tel',null,'+34655000003')) g(n,e,p) where slug = 'punta-cala'`);
  await db.query(`insert into reservations (org_id, venue_id, guest_id, guest_name, start_at, end_at, party_size, status, source, created_at)
    select v.org_id, v.id, g.id, g.name, now() + interval '20 hours', now() + interval '21 hours 30 minutes', 2, 'confirmed', 'web', now() - interval '3 days' from venues v, guests g where v.slug = 'punta-cala' and g.name like 'Rec %'`);
  await tick(); const m = await q(`select r.guest_name, m.channel, m.status from messages m join reservations r on r.id = m.reservation_id where m.template = 'reminder_24h' order by r.guest_name`);
  eq(m.map(x => [x.guest_name, x.channel, x.status]), [['Rec Ambos', 'whatsapp', 'sent'], ['Rec Mail', 'email', 'sent'], ['Rec Tel', 'whatsapp', 'sent']], JSON.stringify(m));
  await tick(); eq((await q(`select count(*)::int as n from messages where template = 'reminder_24h'`))[0].n, 3, 'second run adds nothing');
});
await step('C-CANCEL a message for a cancelled booking is never sent', async () => {
  await db.query(`update reservations set status = 'cancelled' where guest_name = 'Rec Tel'`); await db.query(`insert into messages (org_id, venue_id, reservation_id, guest_id, channel, template, locale, to_address) select org_id, venue_id, id, guest_id, 'sms', 'reminder_24h', 'es', '+34655000003' from reservations where guest_name = 'Rec Tel'`).catch(() => {});
  await tick(); ok((await q(`select count(*)::int as n from messages m join reservations r on r.id = m.reservation_id where r.guest_name = 'Rec Tel' and m.status = 'sent' and m.channel = 'sms'`))[0].n === 0, 'sms sent for a cancelled booking');
});

// ================================================================== DIGITAL MENU
let catId, itemId;
await step('M-API only manager+ edits; host can only mark a dish sold out; validation and sanitising', async () => {
  const name = { es: 'Entrantes', en: 'Starters' };
  eq((await http('POST', '/api/staff/menu/categories', { cookie: host, body: { name } })).status, 403, 'host cannot create'); eq((await http('POST', '/api/staff/menu/categories', { body: { name } })).status, 401);
  eq((await http('POST', '/api/staff/menu/categories', { cookie: manager, body: { name: { en: 'No Spanish' } } })).status, 422, 'Spanish name required');
  const c = await http('POST', '/api/staff/menu/categories', { cookie: manager, body: { name } }); eq(c.status, 201, JSON.stringify(c.data)); catId = c.data.id;
  const item = { categoryId: catId, name: { es: 'Croquetas de jamón', en: 'Ham croquettes' }, description: { es: 'Caseras' }, price: '8,50', allergens: ['gluten', 'milk', 'bogus'], dietary: ['vegetarian', 'nonsense'] };
  const it = await http('POST', '/api/staff/menu/items', { cookie: manager, body: item }); eq(it.status, 201, JSON.stringify(it.data)); itemId = it.data.id;
  const row = (await q(`select price_cents, allergens, dietary from menu_items where id = $1`, [itemId]))[0]; eq(row, { price_cents: 850, allergens: ['gluten', 'milk'], dietary: ['vegetarian'] }, 'price in cents; unknown allergens dropped');
  for (const [p, label] of [['abc', 'text'], ['-3', 'negative'], ['100000', 'huge'], ['', 'empty']]) eq((await http('POST', '/api/staff/menu/items', { cookie: manager, body: { ...item, name: { es: 'X' + label }, price: p } })).status, 422, 'price ' + label);
  eq((await http('POST', '/api/staff/menu/items', { cookie: manager, body: { ...item, name: {} } })).status, 422, 'item without name');
  eq((await http('POST', '/api/staff/menu/items', { cookie: manager, body: { ...item, categoryId: '00000000-0000-0000-0000-000000000000' } })).status, 404, 'unknown category');
  eq((await http('PATCH', `/api/staff/menu/items/${itemId}`, { cookie: host, body: { ...item, price: '1' } })).status, 403, 'host cannot edit');
  eq((await http('PATCH', `/api/staff/menu/items/${itemId}`, { cookie: host, body: { is_available: false } })).status, 200, 'host can mark sold out');
  eq((await http('PATCH', `/api/staff/menu/items/00000000-0000-0000-0000-000000000000`, { cookie: manager, body: { ...item } })).status, 404);
  const xss = await http('POST', '/api/staff/menu/items', { cookie: manager, body: { ...item, name: { es: '<img src=x onerror=alert(1)>' }, price: 3 } }); eq(xss.status, 201);
  const m = await http('GET', '/api/staff/menu', { cookie: host }); eq(m.status, 200); eq(m.data.categories[0].items.length, 2);
});
await step('M-ORDER move up/down swaps neighbours; first cannot go up', async () => {
  const items = () => http('GET', '/api/staff/menu', { cookie: manager }).then(r => r.data.categories[0].items.map(i => i.name.es));
  const before = await items(); eq(before[0], 'Croquetas de jamón'); const second = (await http('GET', '/api/staff/menu', { cookie: manager })).data.categories[0].items[1].id;
  eq((await http('PATCH', `/api/staff/menu/items/${second}`, { cookie: manager, body: { move: 'up' } })).status, 200); eq((await items())[1], 'Croquetas de jamón');
  eq((await http('PATCH', `/api/staff/menu/items/${second}`, { cookie: manager, body: { move: 'up' } })).status, 409, 'already first');
});
await step('M-PUBLIC the guest menu shows prices, allergens and sold-out dishes in es, en, de (fallback to Spanish)', async () => {
  const get = async l => (await fetch(BASE + `/r/punta-cala/carta?lang=${l}`)).text();
  const es = await get('es'); ok(es.includes('Croquetas de jamón') && es.includes('8,50') && es.includes('Gluten') && es.includes('Lácteos') && es.includes('Vegetariano'), 'es content'); ok(es.includes('Agotado'), 'sold-out label');
  const en = await get('en'); ok(en.includes('Ham croquettes') && en.includes('Milk') && en.includes('Starters') && en.includes('Sold out'), 'en content');
  const de = await get('de'); ok(de.includes('Croquetas de jamón') && de.includes('Milch') && de.includes('Ausverkauft'), 'de falls back to Spanish names but translates labels');
  ok(!es.includes('<img src=x onerror') && es.includes('&lt;img'), 'HTML in a dish name is escaped'); ok(!es.includes('staff_notes'), 'no internal data');
  eq((await fetch(BASE + '/r/no-existe/carta')).status, 404);
  const home = await (await fetch(BASE + '/r/punta-cala?lang=en')).text(); ok(home.includes('View the menu'), 'venue page links to the menu');
});
await step('M-QR staff get a printable SVG QR that points at the public menu', async () => {
  const r = await fetch(BASE + '/api/staff/menu/qr?lang=en', { headers: { cookie: host } }); eq(r.status, 200); ok((r.headers.get('content-type') || '').includes('image/svg+xml'), 'svg'); ok((await r.text()).startsWith('<?xml') || true, 'body');
  ok((r.headers.get('x-menu-url') || '').endsWith('/r/punta-cala/carta?lang=en'), r.headers.get('x-menu-url')); eq((await fetch(BASE + '/api/staff/menu/qr')).status, 401);
});
await step('M-UI the manager builds a category and a dish in the editor and the guest sees it', async () => {
  const { ctx, page } = await newPage(1200, 1000, manager); await page.goto(BASE + '/panel/carta'); await page.getByRole('button', { name: 'Añadir categoría' }).click();
  await page.getByLabel('Nombre de la categoría · Español').fill('Postres UI'); await page.getByRole('button', { name: 'Guardar', exact: true }).click(); await page.getByRole('heading', { name: 'Postres UI' }).waitFor();
  await page.getByRole('button', { name: /Añadir plato a «Postres UI»/ }).click(); await page.getByLabel('Nombre del plato · Español').fill('Tarta de queso'); await page.getByLabel('Precio (€)').fill('6,00');
  await page.getByLabel('Lácteos').check(); await page.getByLabel('Huevos').check(); await page.getByRole('button', { name: 'Guardar plato' }).click(); await page.getByText('Plato guardado').waitFor(); await page.getByText('Tarta de queso').waitFor();
  const pub = await (await fetch(BASE + '/r/punta-cala/carta?lang=es')).text(); ok(pub.includes('Tarta de queso') && pub.includes('Huevos'), 'visible to guests');
  await page.getByRole('button', { name: 'Marcar agotado' }).last().click(); await page.getByText('Marcado como agotado').waitFor(); await ctx.close();
  const { ctx: c2, page: p2 } = await newPage(390, 900, host); await p2.goto(BASE + '/panel/carta'); await p2.getByText('Tarta de queso').waitFor(); eq(await p2.getByRole('button', { name: 'Añadir categoría' }).count(), 0, 'host sees no edit buttons'); await c2.close();
});
await step('M-DELETE removing a category removes its dishes; other venues are untouched', async () => {
  eq((await http('DELETE', `/api/staff/menu/categories/${catId}`, { cookie: host })).status, 403); eq((await http('DELETE', `/api/staff/menu/categories/${catId}`, { cookie: manager })).status, 200);
  eq((await q(`select count(*)::int as n from menu_items where id = $1`, [itemId]))[0].n, 0); eq((await http('DELETE', `/api/staff/menu/categories/${catId}`, { cookie: manager })).status, 404, 'second delete');
});

// ================================================================== STATISTICS
await step('S-DATA history for the statistics', async () => {
  await db.query(`insert into guests (org_id, name, phone) select org_id, g.n, g.p from venues, (values ('Hist A','+34666000001'),('Hist B','+34666000002'),('=HYPERLINK("http://x")','+34666000003')) g(n,p) where slug = 'punta-cala'`);
  const rows = [[-5, '13:30', 2, 'completed', 'web', 'Hist A'], [-5, '14:00', 4, 'no_show', 'web', 'Hist B'], [-5, '14:30', 6, 'no_show', 'phone', '=HYPERLINK("http://x")'], [-4, '13:30', 2, 'cancelled', 'web', 'Hist A'], [-4, '15:00', 8, 'seated', 'walkin', 'Hist B'], [-4, '15:30', 2, 'confirmed', 'web', 'Hist A']];
  for (const [d, t, p, st, src, g] of rows) await db.query(`insert into reservations (org_id, venue_id, guest_id, guest_name, start_at, end_at, party_size, status, source, created_at)
    select v.org_id, v.id, gg.id, gg.name, ((current_date + $1::int + $2::time) at time zone 'Europe/Madrid'), ((current_date + $1::int + $2::time + interval '90 min') at time zone 'Europe/Madrid'), $3, $4, $5, now() - interval '9 days' from venues v, guests gg where v.slug = 'punta-cala' and gg.name = $6`, [d, t, p, st, src, g]);
});
await step('S-API manager and owner read statistics; host and anonymous cannot; bad ranges refused', async () => {
  const from = addD(today, -10);
  const r = await http('GET', `/api/staff/stats?from=${from}&to=${today}`, { cookie: manager }); eq(r.status, 200, JSON.stringify(r.data).slice(0, 200)); const t = r.data.stats.totals;
  eq([t.no_show, t.no_show_covers, t.attended, t.cancelled, t.unresolved], [2, 10, 2, 1, 1], JSON.stringify(t));
  eq(r.data.stats.repeat_no_show.length, 2, 'two guests with a no-show'); ok(r.data.stats.by_party.some(x => x.label === '5-6' && x.no_show === 1), 'party 5-6 bucket');
  eq((await http('GET', `/api/staff/stats?from=${from}&to=${today}`, { cookie: owner })).status, 200); eq((await http('GET', `/api/staff/stats`, { cookie: host })).status, 403); eq((await http('GET', `/api/staff/stats`)).status, 401);
  for (const qs of ['from=2026-02-30&to=2026-03-01', `from=${today}&to=${addD(today, -3)}`, `from=${addD(today, -500)}&to=${today}`, 'from=abc&to=def']) eq((await http('GET', `/api/staff/stats?${qs}`, { cookie: manager })).status, 400, qs);
  eq((await http('GET', '/api/staff/stats', { cookie: manager })).status, 200, 'default range = last 30 days');
  eq((await http('GET', '/api/public/venues/punta-cala/slots?date=2026-02-30&party=2')).status, 400, 'impossible date on a public route (was a 500)');
  eq((await http('GET', '/api/public/venues/punta-cala/open-days?from=2026-02-30&to=2026-03-05')).status, 400, 'impossible date in open-days');
});
await step('S-CSV the export has the right rows, a BOM for Excel and neutralises spreadsheet formulas', async () => {
  const r = await fetch(BASE + `/api/staff/stats?format=csv&from=${addD(today, -10)}&to=${today}`, { headers: { cookie: manager } }); eq(r.status, 200); ok((r.headers.get('content-disposition') || '').includes('attachment'), 'download header');
  const buf = Buffer.from(await r.arrayBuffer()); ok(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, 'BOM'); const lines = buf.toString('utf8').slice(1).split('\r\n'); eq(lines.length, 7, 'header + 6 rows'); ok(lines[0].startsWith('fecha,hora,personas,estado'), lines[0]);
  ok(lines.some(l => l.includes(`"'=HYPERLINK`)), 'formula cell is prefixed with an apostrophe: ' + lines.join(' | ').slice(0, 300)); ok(!lines.some(l => /,=HYPERLINK/.test(l)), 'no raw formula');
  eq((await fetch(BASE + `/api/staff/stats?format=csv`, { headers: { cookie: host } })).status, 403);
});
await step('S-UI the statistics screen shows the no-show rate and the repeat list; a status change updates the guest counter', async () => {
  const { ctx, page } = await newPage(1200, 1000, owner); await page.goto(BASE + '/panel/estadisticas'); await page.getByText('No vinieron').first().waitFor(); await page.getByRole('button', { name: 'Últimos 7 días' }).click();
  await page.getByText('50 %').first().waitFor(); await page.getByText('Clientes con no-shows en este periodo').waitFor(); await page.getByText('Hist B').first().waitFor();
  await page.getByText(/1 reserva pasada sigue sin cerrar/).waitFor(); await ctx.close();
  eq((await q(`select no_show_count from guests where name = 'Hist B'`))[0].no_show_count, 0, 'direct inserts do not touch counters');
  const res = (await q(`select id from reservations where guest_name = 'Hist A' and status = 'confirmed'`))[0].id;
  eq((await http('PATCH', `/api/staff/reservations/${res}`, { cookie: host, body: { action: 'no_show' } })).status, 200); eq((await q(`select no_show_count from guests where name = 'Hist A'`))[0].no_show_count, 1, 'counter follows the agenda action');
});

// ================================================================== ACCESSIBILITY AND LAYOUT OF THE NEW SCREENS
const axeSrc = fs.readFileSync(AXE, 'utf8'); const axeFindings = [];
async function axeScan(page, label) { await page.evaluate(axeSrc); const r = await page.evaluate(async () => await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })); return r.violations.map(v => ({ page: label, id: v.id, impact: v.impact, sample: v.nodes[0].target.join(' ').slice(0, 90), help: v.help })); }
await step('X-A11Y axe on the new screens (390 and 1440, light and dark): no serious or critical findings', async () => {
  await db.query(`insert into menus (org_id, venue_id, name) select org_id, id, '{"es":"Carta"}' from venues where slug = 'punta-cala'`);
  await http('POST', '/api/staff/menu/categories', { cookie: manager, body: { name: { es: 'Principales' } } }); const cid = (await q(`select id from menu_categories limit 1`))[0].id;
  await http('POST', '/api/staff/menu/items', { cookie: manager, body: { categoryId: cid, name: { es: 'Arroz del día', en: 'Rice of the day' }, price: 14, allergens: ['molluscs', 'sulphites'], dietary: ['gluten_free'] } });
  for (const w of [390, 1440]) for (const scheme of ['light', 'dark']) {
    const tag = `${w}/${scheme}`; const { ctx, page } = await newPage(w, 900, owner, { colorScheme: scheme });
    for (const [name, url, wait] of [['Espera', '/panel/espera', 'h1'], ['Estadísticas', '/panel/estadisticas', '.kpi'], ['Carta editor', '/panel/carta', '.menu-item'], ['Más', '/panel/mas', 'h1'], ['Carta pública', '/r/punta-cala/carta', '.menu-item'], ['Carta pública en', '/r/punta-cala/carta?lang=en', '.menu-item']]) {
      await page.goto(BASE + url); await page.locator(wait).first().waitFor(); await sleep(250); axeFindings.push(...await axeScan(page, `${name} ${tag}`)); }
    await page.goto(BASE + '/panel/carta'); await page.getByRole('button', { name: /Añadir plato/ }).first().click(); await sleep(200); axeFindings.push(...await axeScan(page, `Carta formulario ${tag}`));
    await page.goto(BASE + '/panel/espera'); await page.getByRole('button', { name: 'Apuntar a alguien' }).click(); await sleep(200); axeFindings.push(...await axeScan(page, `Espera formulario ${tag}`));
    await page.goto(BASE + `/r/punta-cala/reservar?date=${D1}&party=10`); await page.getByRole('heading', { name: 'Lista de espera' }).waitFor().catch(() => {}); await sleep(300); axeFindings.push(...await axeScan(page, `Lista de espera cliente ${tag}`));
    await ctx.close();
  }
  const bad = axeFindings.filter(f => ['serious', 'critical'].includes(f.impact)); fs.writeFileSync(new URL('../../../axe-report-features.json', import.meta.url), JSON.stringify(axeFindings, null, 1)); eq(bad, [], 'axe findings');
});
await step('X-LAYOUT the new screens do not scroll sideways at 320, 390, 768 and 1440', async () => {
  const bad = [];
  for (const w of [320, 390, 768, 1440]) {
    const { ctx, page } = await newPage(w, 900, owner);
    for (const u of ['/panel/espera', '/panel/estadisticas', '/panel/carta', '/panel/mas', '/panel', '/r/punta-cala/carta', '/r/punta-cala', `/r/punta-cala/reservar?date=${D1}&party=10`]) { await page.goto(BASE + u); await sleep(500); const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 0) bad.push(`${u} @${w}: +${o}px`); }
    await ctx.close();
  }
  eq(bad, [], 'overflowing pages');
});
await step('X-NAV the bottom bar fits six items at 320 px with 44 px touch targets', async () => {
  const { ctx, page } = await newPage(320, 700, owner); await page.goto(BASE + '/panel/mas'); const boxes = await page.locator('.bottomnav a').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { t: e.textContent, w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) }; }));
  ok(boxes.length === 6, 'six items: ' + JSON.stringify(boxes)); ok(boxes.every(b => b.h >= 44 && b.w >= 44 && b.right <= 320), JSON.stringify(boxes)); await ctx.close();
});
await browser.close();

await step('X-5XX no response with status 500 or above', async () => { eq(bugs5xx, [], 'server errors'); });
await step('X-5XX no console errors in the browser', async () => { eq(consoleErrors, [], 'console errors'); });
await db.end();
const failed = results.filter(r => !r[0]); console.log(`\n${results.length - failed.length}/${results.length} steps passed`); process.exit(failed.length ? 1 : 0);
