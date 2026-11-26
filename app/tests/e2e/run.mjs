// End-to-end test against a running server (default http://localhost:3000) and the local development database.
// Run:  npm run build && npm start   (another terminal)   then   NODE_PATH=/opt/node22/lib/node_modules npm run test:e2e
import { createRequire } from 'node:module';
import fs from 'node:fs';
import pg from 'pg';

const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const DB = process.env.DATABASE_URL || 'postgres://postgres@localhost:5433/farito';
const SHOTS = new URL('../../../clone-screens/', import.meta.url).pathname;
fs.mkdirSync(SHOTS, { recursive: true });
if (!/localhost|127\.0\.0\.1/.test(DB)) throw new Error('The e2e test resets booking data: refusing to run against a non-local database.');

const db = new pg.Client({ connectionString: DB }); await db.connect();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
await db.query('truncate reservations, guests, messages, venue_closures, table_blocks, audit_log cascade');
await db.query('delete from venue_schedules where priority >= 100');

const results = []; const consoleErrors = [];
async function step(name, fn) {
  try { await fn(); results.push([true, name]); console.log('PASS', name); }
  catch (e) { results.push([false, name, e.message.split('\n')[0]]); console.log('FAIL', name, '\n     ', e.message.split('\n').slice(0, 3).join('\n      ')); }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m ?? 'expected'}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
const ok = (c, m) => { if (!c) throw new Error(m); };

const browser = await chromium.launch();
async function newPage(w = 390, h = 844, name = 'page') {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource.*(401|409|422|429)/.test(m.text())) consoleErrors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', e => consoleErrors.push(`${name}: ${e.message}`));
  return { ctx, page };
}
const shot = (page, n) => page.screenshot({ path: SHOTS + n + '.png', fullPage: true });
const overflow = async (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// ---- dates (venue time zone is Europe/Madrid)
const ymd = d => d.toISOString().slice(0, 10);
const addD = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const od = await (await fetch(`${BASE}/api/public/venues/punta-cala/open-days?from=${addD(today, 2)}&to=${addD(today, 40)}`)).json();
const openDays = od.days.filter(d => d.is_open).map(d => d.day);
const DAY = openDays[0], DAY2 = openDays.find(d => d > addD(DAY, 6)) ?? openDays[3];
const closedDay = od.days.find(d => !d.is_open && d.day > DAY).day;
const tuesday = (() => { for (let i = 5; i < 60; i++) { const d = addD(today, i); if (new Date(d + 'T12:00:00Z').getUTCDay() === 2) return d; } })();
console.log(`dates: today ${today}, booking day ${DAY}, second day ${DAY2}, closed day ${closedDay}, tuesday ${tuesday}`);

async function pickDate(page, date) {
  const [y, m] = date.split('-').map(Number);
  const want = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, 15, 12)));
  for (let i = 0; i < 4; i++) { if ((await page.locator('.cal-head h3').innerText()).toLowerCase() === want.toLowerCase()) break; await page.getByRole('button', { name: 'Mes siguiente' }).click(); }
  await page.locator('.cal-day', { hasText: new RegExp(`^${Number(date.slice(8))}$`) }).click();
}
async function fillDetails(page, { name, phone, email, notes }) {
  await page.getByLabel('Nombre', { exact: true }).fill(name); if (phone) await page.getByLabel('Teléfono').fill(phone); if (email) await page.getByLabel('Email').fill(email);
  if (notes) await page.getByLabel(/Comentarios/).fill(notes);
}

let guestToken, requestToken, requestId;

// =====================================================================  GUEST
await step('S01 venue page shows name, hours and a book button (es)', async () => {
  const { ctx, page } = await newPage(390, 844, 'S01');
  await page.goto(BASE + '/'); await page.waitForURL(/\/r\/punta-cala/);
  ok(await page.getByRole('heading', { name: 'Punta Cala' }).isVisible(), 'h1'); ok(await page.getByText('viernes a domingo').isVisible(), 'winter hours');
  ok(await page.getByRole('link', { name: 'Reservar mesa' }).isVisible(), 'book button'); eq(await overflow(page), 0, 'horizontal overflow at 390');
  await shot(page, 'S01-venue-390'); await ctx.close();
});

await step('S02-S03-S05 guest books a table for 4 on the terrace, with slots grouped by hour up to 16:20', async () => {
  const { ctx, page } = await newPage(390, 844, 'booking');
  await page.goto(BASE + '/r/punta-cala/reservar?lang=es');
  await page.getByRole('button', { name: '+' }).click(); await page.getByRole('button', { name: '+' }).click(); eq(await page.locator('#party-out').innerText(), '4', 'party');
  await page.getByText('Terraza, frente al mar').click();
  await pickDate(page, DAY);
  await page.locator('.slot').first().waitFor();
  const hours = await page.locator('.slot-group h4').allInnerTexts(); ok(hours.length >= 4, 'hour groups: ' + hours.join(','));
  const labels = await page.locator('.slot').allInnerTexts(); eq(labels[0], '13:30', 'first slot'); eq(labels.at(-1), '16:20', 'last slot'); eq(labels.length, 18, '18 lunch slots');
  eq(await overflow(page), 0, 'no horizontal overflow'); await shot(page, 'S02-book-390');
  await page.locator('.slot', { hasText: '14:30' }).click(); await page.getByRole('button', { name: 'Continuar con 14:30' }).click();
  await page.getByRole('heading', { name: 'Tus datos' }).waitFor();
  // validation: nothing filled
  await page.getByRole('button', { name: 'Confirmar reserva' }).click(); ok(await page.getByText('Escribe tu nombre.').isVisible(), 'name error');
  await fillDetails(page, { name: 'Ana E2E', phone: '611 222 333', email: 'e2e-ana@example.com', notes: 'Cumpleaños, sin gluten' });
  await shot(page, 'S03-details-390');
  await page.getByRole('button', { name: 'Confirmar reserva' }).click();
  await page.waitForURL(/\/b\/[0-9a-f]{32}/); guestToken = page.url().match(/\/b\/([0-9a-f]{32})/)[1];
  ok(await page.getByText('Reserva confirmada').first().isVisible(), 'confirmed banner'); ok(await page.getByText('Cumpleaños, sin gluten').isVisible(), 'guest comments shown');
  eq(await overflow(page), 0, 'no overflow on S05'); await shot(page, 'S05-confirmed-390');
  const r = (await q(`select r.status, r.party_size, r.source, (select count(*) from reservation_tables where reservation_id = r.id and active)::int as tables,
                       (select z.name from reservation_tables rt join tables t on t.id = rt.table_id join zones z on z.id = t.zone_id where rt.reservation_id = r.id limit 1) as zone,
                       to_char(r.start_at at time zone 'Europe/Madrid', 'HH24:MI') as local_time from reservations r where public_token = $1`, [guestToken]))[0];
  eq(r.status, 'confirmed', 'status'); eq(r.party_size, 4, 'party'); eq(r.zone, 'Terraza', 'zone'); eq(r.tables, 1, 'one 4-seat table'); eq(r.local_time, '14:30', 'local time');
  await ctx.close();
});

await step('confirmation email is queued and sent through the outbox (dev adapter logs it)', async () => {
  await new Promise(r => setTimeout(r, 1500));
  const m = (await q(`select m.status, m.template, m.to_address, m.locale from messages m join reservations r on r.id = m.reservation_id where r.public_token = $1`, [guestToken]))[0];
  ok(m, 'message row'); eq(m.template, 'booking_confirmed'); eq(m.to_address, 'e2e-ana@example.com'); eq(m.status, 'sent', 'outbox status');
});

await step('manage page: ICS download works, then the guest cancels and the table is freed', async () => {
  const { ctx, page } = await newPage(390, 844, 'manage');
  const ics = await (await page.request.get(`${BASE}/api/public/reservations/${guestToken}/ics`)).text(); ok(ics.includes('BEGIN:VEVENT') && ics.includes('DTSTART:'), 'ics content');
  await page.goto(`${BASE}/b/${guestToken}`); await page.getByRole('button', { name: 'Cancelar reserva' }).click(); ok(await page.getByRole('alertdialog').isVisible(), 'confirm step');
  await page.getByRole('button', { name: 'Sí, cancelar' }).click(); await page.getByText('Reserva cancelada').first().waitFor();
  const r = (await q(`select status, (select count(*) from reservation_tables where reservation_id = r.id and active)::int as active_tables from reservations r where public_token = $1`, [guestToken]))[0];
  eq(r.status, 'cancelled'); eq(r.active_tables, 0, 'table released'); await ctx.close();
});

await step('large party (12): request flow, no table, "we contact you within 24 h"', async () => {
  const { ctx, page } = await newPage(390, 844, 'large');
  await page.goto(BASE + '/r/punta-cala/reservar?lang=es');
  for (let i = 0; i < 10; i++) await page.getByRole('button', { name: '+' }).click();
  ok(await page.getByText('Grupos de más de 10 personas').isVisible(), 'large banner'); ok(!(await page.getByText('¿Dónde os apetece?').isVisible().catch(() => false)), 'zone chooser hidden');
  await pickDate(page, DAY2); await page.getByLabel(/Hora aproximada/).waitFor(); await shot(page, 'S02-large-party-390');
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await fillDetails(page, { name: 'Grupo E2E', phone: '+34 622 333 444', email: 'e2e-grupo@example.com', notes: 'Comunión, 12 personas' });
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await page.waitForURL(/\/b\//); requestToken = page.url().match(/\/b\/([0-9a-f]{32})/)[1];
  ok(await page.getByText('Solicitud recibida').first().isVisible(), 'request banner'); ok(await page.getByText('Aún no es una reserva confirmada').isVisible(), 'not confirmed text'); await shot(page, 'S05-request-390');
  const r = (await q(`select id, status, needs_followup, (select count(*) from reservation_tables where reservation_id = r.id)::int as tables, followup_due_at - created_at as due from reservations r where public_token = $1`, [requestToken]))[0];
  requestId = r.id; eq(r.status, 'pending'); eq(r.needs_followup, true); eq(r.tables, 0, 'no table yet'); eq(r.due.days === 1 || r.due.hours === 24, true, '24h deadline');
  await ctx.close();
});

await step('languages: fr and de pages are translated', async () => {
  const { ctx, page } = await newPage(390, 844, 'lang');
  await page.goto(BASE + '/r/punta-cala?lang=fr'); ok(await page.getByText('Réserver une table').first().isVisible(), 'fr');
  await page.goto(BASE + '/r/punta-cala/reservar?lang=de'); ok(await page.getByText('Wie viele seid ihr?').isVisible(), 'de');
  await page.goto(BASE + '/r/punta-cala/reservar?lang=en'); ok(await page.getByText('How many are you?').isVisible(), 'en');
  await page.getByRole('button', { name: 'Français' }).click(); await page.getByText('Combien êtes-vous ?').waitFor(); await ctx.close();
});

await step('closed days cannot be picked; slots API returns nothing for them', async () => {
  const slots = await (await fetch(`${BASE}/api/public/venues/punta-cala/slots?date=${closedDay}&party=2`)).json(); eq(slots.slots.length, 0, 'closed day has no slots');
  const { ctx, page } = await newPage(); await page.goto(BASE + '/r/punta-cala/reservar'); await page.locator('.cal-day:not(:disabled)').first().waitFor();
  const [y, m] = closedDay.split('-').map(Number); const want = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, 15, 12)));
  for (let i = 0; i < 4; i++) { if ((await page.locator('.cal-head h3').innerText()).toLowerCase() === want.toLowerCase()) break; await page.getByRole('button', { name: 'Mes siguiente' }).click(); }
  const btn = page.locator('.cal-day', { hasText: new RegExp(`^${Number(closedDay.slice(8))}$`) }); ok(await btn.isDisabled(), 'closed day is disabled'); ok(/cerrado/.test(await btn.getAttribute('aria-label')), 'label says cerrado');
  await ctx.close();
});

await step('public API: bad contact is refused, honeypot is ignored, past party limit refused', async () => {
  const slotsRes = await (await fetch(`${BASE}/api/public/venues/punta-cala/slots?date=${DAY}&party=2`)).json(); const startAt = slotsRes.slots[3].slot_at;
  const post = (b) => fetch(`${BASE}/api/public/venues/punta-cala/reservations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  let r = await post({ startAt, party: 2, name: 'X', email: 'not-an-email' }); eq(r.status, 422, 'bad email'); eq((await r.json()).error, 'contact');
  r = await post({ startAt, party: 2, name: 'X' }); eq(r.status, 422, 'no contact');
  const before = (await q('select count(*)::int as n from reservations'))[0].n; r = await post({ startAt, party: 2, name: 'Bot', email: 'bot@example.com', website: 'http://spam' }); eq(r.status, 200); eq((await q('select count(*)::int as n from reservations'))[0].n, before, 'honeypot created nothing');
  r = await post({ startAt, party: 99, name: 'Big', email: 'big@example.com' }); eq(r.status, 422, 'party over limit');
});

// =====================================================================  STAFF
await step('S11 staff area is protected; wrong PIN is refused; host signs in with the PIN pad', async () => {
  let r = await fetch(`${BASE}/api/staff/agenda`); eq(r.status, 401, 'API without session');
  const { ctx, page } = await newPage(390, 844, 'login');
  await page.goto(BASE + '/panel'); await page.waitForURL(/\/entrar/); await shot(page, 'S11-login-names-390');
  await page.getByRole('button', { name: 'Anfitrión' }).click();
  for (const d of '1111') await page.getByRole('button', { name: d, exact: true }).click(); await page.getByRole('button', { name: 'Entrar' }).click(); await page.getByText('PIN incorrecto.').waitFor(); await shot(page, 'S11-login-pin-390');
  for (const d of '6933') await page.getByRole('button', { name: d, exact: true }).click(); await page.getByRole('button', { name: 'Entrar' }).click(); await page.waitForURL(/\/panel$/); ok(await page.getByRole('link', { name: 'Agenda' }).first().isVisible(), 'nav'); await ctx.close();
});

// one logged-in host context for the next steps
const host = await newPage(390, 844, 'host'); const hp = host.page;
await hp.goto(BASE + '/entrar'); await hp.getByRole('button', { name: 'Anfitrión' }).click(); for (const d of '6933') await hp.getByRole('button', { name: d, exact: true }).click(); await hp.getByRole('button', { name: 'Entrar' }).click(); await hp.waitForURL(/\/panel$/);

await step('S13 staff creates a phone booking at 16:20 with comments and internal notes', async () => {
  await hp.goto(BASE + '/panel/nueva');
  await hp.getByLabel('Nombre').fill('Marta E2E'); await hp.getByLabel(/Teléfono/).fill('611 333 444'); await hp.getByLabel('Día').fill(DAY); await hp.getByLabel('Hora').fill('16:20');
  await hp.getByLabel(/^Comentarios/).fill('Trae una tarta a las 15:30'); await hp.getByLabel(/^Notas internas/).fill('Avisar a cocina'); await shot(hp, 'S13-new-390');
  await hp.getByRole('button', { name: 'Guardar reserva' }).click(); await hp.getByText(/Reserva guardada: Marta E2E/).waitFor();
  const r = (await q(`select source, notes, staff_notes, status, to_char(start_at at time zone 'Europe/Madrid','HH24:MI') as t, (select count(*) from reservation_tables where reservation_id = r.id)::int as tables from reservations r where notes = 'Trae una tarta a las 15:30'`))[0];
  eq(r.t, '16:20', 'minute precision'); eq(r.source, 'phone'); eq(r.staff_notes, 'Avisar a cocina'); eq(r.status, 'confirmed'); eq(r.tables, 1, 'table auto-assigned');
});

await step('S13 staff picks exact tables on the plan; a taken table is refused', async () => {
  await hp.goto(BASE + '/panel/nueva');
  await hp.getByLabel('Nombre').fill('Luca E2E'); await hp.getByLabel('Día').fill(DAY); await hp.getByLabel('Hora').fill('14:00');
  await hp.getByRole('button', { name: 'Elegir en el plano' }).click(); await hp.locator('[data-table="S4-a"]').waitFor();
  await hp.locator('[data-table="S4-a"]').click(); await hp.locator('[data-table="S4-b"]').click(); await shot(hp, 'S13-pick-tables-390');
  await hp.getByRole('button', { name: 'Guardar reserva' }).click(); await hp.getByText(/Reserva guardada: Luca E2E/).waitFor();
  const t = (await q(`select string_agg(t.name, '+' order by t.name) as names from reservations r join reservation_tables rt on rt.reservation_id = r.id join tables t on t.id = rt.table_id join guests g on g.id = r.guest_id where g.name = 'Luca E2E'`))[0].names; eq(t, 'S4-a+S4-b');
  // same table again, overlapping time -> the plan marks it unavailable, so force it through the API
  const r = await hp.request.post(`${BASE}/api/staff/reservations`, { data: { name: 'Doble E2E', phone: '611999888', party: 2, startAt: (await q(`select start_at from reservations r join guests g on g.id = r.guest_id where g.name = 'Luca E2E'`))[0].start_at, source: 'staff', tables: [(await q(`select id from tables where name = 'S4-a'`))[0].id] } });
  eq(r.status(), 409, 'double booking refused'); eq((await r.json()).error, 'table_unavailable');
});

await step('S12 agenda lists the day, shows comments and internal notes, and Sentar changes the status', async () => {
  await hp.goto(BASE + '/panel'); await hp.locator('input[type=date]').fill(DAY); const row = hp.locator('.res', { hasText: 'Marta E2E' }); await row.waitFor();
  ok((await hp.locator('.res time').allInnerTexts()).includes('16:20'), 'time shown'); await shot(hp, 'S12-agenda-390');
  await row.locator('.row-main').click(); ok(await hp.getByText('Interno: Avisar a cocina').isVisible(), 'internal note visible to staff'); ok(await hp.getByText('Comentarios: Trae una tarta').isVisible(), 'guest comments');
  await row.getByRole('button', { name: 'Sentar' }).click(); await row.getByText('Sentada').first().waitFor();
  eq((await q(`select status from reservations where staff_notes = 'Avisar a cocina'`))[0].status, 'seated');
  eq(await overflow(hp), 0, 'no overflow on agenda'); ok(await hp.getByText('1 solicitud por confirmar').isVisible(), 'requests banner');
});

await step('S14 plan shows who has each table at a chosen time', async () => {
  await hp.goto(BASE + '/panel/plano'); await hp.getByLabel('Fecha').fill(DAY); await hp.getByLabel('Hora').fill('14:00');
  await hp.waitForFunction(() => document.querySelector('[data-table="S4-a"]')?.getAttribute('data-status') === 'reserved', null, { timeout: 15000 }); eq(await hp.locator('[data-table="S4-a"]').getAttribute('data-status'), 'reserved'); eq(await hp.locator('[data-table="S4-c"]').getAttribute('data-status'), 'free', 'third module of S4 still free');
  await hp.locator('[data-table="S4-a"]').click(); ok(await hp.getByText(/Luca E2E/).first().isVisible(), 'details'); await shot(hp, 'S14-plan-390');
});

await step('Gestión (host): can close and block, cannot open dates; closing previews affected bookings', async () => {
  await hp.goto(BASE + '/panel/gestion'); await hp.getByRole('button', { name: /Cerrar fechas/ }).waitFor(); eq(await hp.getByRole('button', { name: /Abrir fechas/ }).count(), 0, 'host has no Abrir fechas');
  await hp.getByRole('button', { name: /Cerrar fechas/ }).click(); await hp.getByLabel('Desde').fill(DAY); await hp.getByLabel('Hasta').fill(DAY);
  await hp.getByText(/afectada/).first().waitFor(); ok(await hp.getByText('Luca E2E').first().isVisible(), 'affected list shows Luca'); await shot(hp, 'gestion-cerrar-fechas-390');
  // now close a different, empty day and verify the guest calendar loses it
  await hp.getByLabel('Desde').fill(DAY2 === DAY ? openDays[4] : openDays[2]); const target = await hp.getByLabel('Desde').inputValue(); await hp.getByLabel('Hasta').fill(target);
  await hp.getByLabel(/Motivo/).fill('e2e carnaval'); await hp.getByText('No afecta a ninguna reserva.').waitFor(); await hp.getByRole('button', { name: /^Cerrar 1 día/ }).click(); await hp.getByText(/Cerrado:/).waitFor();
  const od2 = await (await fetch(`${BASE}/api/public/venues/punta-cala/open-days?from=${target}&to=${target}`)).json(); eq(od2.days[0].is_open, false, 'day closed for guests');
  const slots = await (await fetch(`${BASE}/api/public/venues/punta-cala/slots?date=${target}&party=2`)).json(); eq(slots.slots.length, 0, 'no slots on closed day');
  await hp.getByRole('button', { name: 'Quitar' }).first().click(); await hp.getByText('Cierre quitado').waitFor();
});

await step('Gestión: close one zone (weather) keeps the other zones selling', async () => {
  await hp.goto(BASE + '/panel/gestion'); await hp.getByRole('button', { name: /Bloquear zona/ }).click(); await hp.locator('#z-zone').selectOption({ label: 'Paseo marítimo' }); await hp.getByLabel('Día').fill(DAY2);
  await hp.getByLabel('Motivo').fill('e2e viento'); await hp.getByRole('button', { name: 'Cerrar la zona' }).click(); await hp.getByText(/cerrada el/).waitFor();
  const zones = (await (await fetch(`${BASE}/api/public/venues/punta-cala`)).json()).zones; const paseo = zones.find(z => z.name.startsWith('Paseo')).id, terr = zones.find(z => z.name === 'Terraza').id;
  const sP = await (await fetch(`${BASE}/api/public/venues/punta-cala/slots?date=${DAY2}&party=2&zone=${paseo}`)).json(), sT = await (await fetch(`${BASE}/api/public/venues/punta-cala/slots?date=${DAY2}&party=2&zone=${terr}`)).json();
  eq(sP.slots.length, 0, 'closed zone has no slots'); ok(sT.slots.length > 0, 'terrace still sells');
});

await step('Gestión: blocking a table with a booking previews it, then blocks it; the plan shows it blocked', async () => {
  await hp.goto(BASE + '/panel/gestion'); await hp.getByRole('button', { name: /Bloquear mesas/ }).click(); await hp.getByLabel('Día').fill(DAY); await hp.getByLabel('Desde').fill('13:30'); await hp.getByLabel('Hasta').fill('16:30');
  await hp.locator('[data-table="S4-a"]').waitFor(); await hp.locator('[data-table="S4-a"]').click(); await hp.getByText(/afectada/).first().waitFor(); ok(await hp.getByText('Luca E2E').first().isVisible(), 'affected shown');
  await hp.getByLabel('Motivo').fill('e2e reservada para grupo'); await shot(hp, 'gestion-bloquear-mesas-390');
  await hp.getByRole('button', { name: 'Bloquear igualmente' }).click(); await hp.getByText(/mesa bloqueada/).waitFor();
  eq((await q(`select count(*)::int as n from table_blocks`))[0].n, 1);
  const p = await (await hp.request.get(`${BASE}/api/staff/plan?at=${encodeURIComponent((await q(`select lower(during) as f from table_blocks`))[0].f.toISOString())}`)).json(); eq(p.tables.find(t => t.name === 'S4-a').status, 'blocked', 'plan status');
  const r = await hp.request.post(`${BASE}/api/staff/reservations`, { data: { name: 'Bloq E2E', phone: '611000111', party: 2, startAt: (await q('select lower(during) as f from table_blocks'))[0].f.toISOString(), source: 'staff', tables: [(await q(`select id from tables where name = 'S4-a'`))[0].id] } });
  eq(r.status(), 409, 'blocked table refused');
});

await step('roles: host cannot open dates (API 403); bad Origin is refused', async () => {
  let r = await hp.request.post(`${BASE}/api/staff/open-dates`, { data: { from: DAY, to: DAY, shifts: [{ name: 'Comida', weekdays: [1], first: '13:30', last: '16:20' }] } }); eq(r.status(), 403);
  r = await hp.request.post(`${BASE}/api/staff/closures`, { data: { from: DAY, to: DAY }, headers: { Origin: 'https://evil.example' } }); eq(r.status(), 403, 'cross-origin write');
});

await step('Solicitudes: the large-party request is listed; staff assign S8 and confirm', async () => {
  await hp.goto(BASE + '/panel/solicitudes'); const card = hp.locator('section', { hasText: 'Grupo E2E' }); await card.waitFor(); ok(await card.getByText('Comunión, 12 personas').isVisible(), 'guest notes'); await shot(hp, 'solicitudes-390');
  await card.getByRole('button', { name: 'Asignar mesas y confirmar' }).click(); await hp.locator('[data-table="S8-a"]').waitFor();
  for (const t of ['S8-a', 'S8-b', 'S8-c', 'S8-d']) await hp.locator(`[data-table="${t}"]`).click();
  await hp.getByRole('button', { name: 'Guardar y confirmar' }).click(); await hp.getByText(/Mesas asignadas/).waitFor();
  const r = (await q(`select status, needs_followup, (select count(*) from reservation_tables where reservation_id = r.id and active)::int as tables from reservations r where id = $1`, [requestId]))[0]; eq(r.status, 'confirmed'); eq(r.needs_followup, false); eq(r.tables, 4);
});
await host.ctx.close();

await step('owner: Abrir fechas opens a Tuesday for lunch and guests can book it; settings page loads', async () => {
  const { ctx, page } = await newPage(390, 844, 'owner');
  await page.goto(BASE + '/entrar'); await page.getByRole('button', { name: 'Dueño' }).click(); for (const d of '471100') await page.getByRole('button', { name: d, exact: true }).click(); await page.getByRole('button', { name: 'Entrar' }).click(); await page.waitForURL(/\/panel$/);
  await page.goto(BASE + '/panel/gestion'); await page.getByRole('button', { name: /Abrir fechas/ }).click();
  await page.getByLabel('Nombre').fill('e2e apertura especial'); await page.getByLabel('Desde').fill(tuesday); await page.getByLabel('Hasta').fill(tuesday);
  for (const d of ['viernes', 'sábado', 'domingo']) await page.locator(`.weekdays label:has(input[aria-label="${d}"])`).click(); await page.locator('.weekdays label:has(input[aria-label="martes"])').click(); await shot(page, 'gestion-abrir-fechas-390');
  await page.getByRole('button', { name: 'Abrir fechas' }).last().click(); await page.getByText('Fechas abiertas').waitFor();
  const d1 = await (await fetch(`${BASE}/api/public/venues/punta-cala/open-days?from=${tuesday}&to=${tuesday}`)).json(); eq(d1.days[0].is_open, true, 'tuesday now open');
  const s1 = await (await fetch(`${BASE}/api/public/venues/punta-cala/slots?date=${tuesday}&party=2`)).json(); eq(s1.slots.length, 18, '18 lunch slots on the special day');
  await page.goto(BASE + '/panel/ajustes'); ok(await page.getByRole('heading', { name: 'Zonas y mesas' }).isVisible(), 'settings'); await ctx.close();
});

await step('desktop 1440: agenda, plan and booking page render without overflow', async () => {
  const { ctx, page } = await newPage(1440, 900, 'desktop');
  await page.goto(BASE + '/r/punta-cala'); await shot(page, 'S01-venue-1440'); eq(await overflow(page), 0, 'S01');
  await page.goto(BASE + '/entrar'); await page.getByRole('button', { name: 'Encargado' }).click(); for (const d of '582200') await page.getByRole('button', { name: d, exact: true }).click(); await page.getByRole('button', { name: 'Entrar' }).click(); await page.waitForURL(/\/panel$/);
  await page.locator('input[type=date]').fill(DAY); await page.locator('.res').first().waitFor(); await shot(page, 'S12-agenda-1440'); eq(await overflow(page), 0, 'agenda');
  await page.goto(BASE + '/panel/plano'); await page.locator('[data-table]').first().waitFor(); await shot(page, 'S14-plan-1440'); eq(await overflow(page), 0, 'plan'); ok(await page.locator('.shell-side').isVisible(), 'sidebar at 1440');
  await ctx.close();
});

await step('jobs: tick endpoint needs the secret; reminders queue for tomorrow\'s confirmed bookings', async () => {
  eq((await fetch(`${BASE}/api/jobs/tick`, { method: 'POST' })).status, 401);
  const r = await fetch(`${BASE}/api/jobs/tick`, { method: 'POST', headers: { Authorization: 'Bearer ' + (process.env.CRON_SECRET || 'dev-cron-secret') } }); eq(r.status, 200); ok('queuedReminders' in (await r.json()), 'shape');
});

await step('audit trail: manual changes were logged', async () => {
  const n = (await q(`select count(*)::int as n from audit_log where entity in ('table_blocks','venue_closures','venue_schedules')`))[0].n; ok(n >= 4, 'audit rows: ' + n);
});

await step('no console errors in any page', async () => { eq(consoleErrors.length, 0, 'console errors:\n' + consoleErrors.join('\n')); });

await browser.close(); await db.end();
const failed = results.filter(r => !r[0]); console.log(`\n${results.length - failed.length}/${results.length} steps passed`); process.exit(failed.length ? 1 : 0);
