# Build log: Farito, reservations slice (pilot: Restaurante Punta Cala)

Date: 2026-11-26. App in `app/` (Next.js 16, TypeScript, Tailwind preset from `design/`, Postgres). Booking rules stay in SQL (`schema.sql`); the app calls those functions. Tests: 4 unit, 23 end-to-end steps with a real browser against a real database, plus the SQL suites.

## Screens

| ID | screen | status | what is missing / notes |
| --- | --- | --- | --- |
| S01 | Venue page `/r/punta-cala` | done | hours text is static copy in 4 languages (not read from the calendar) |
| S02 | Date, party, zone, time | done | 10-minute slots grouped by hour (13:30 to 16:20), lunch/dinner tabs, large-party request over 10 |
| S03 | Guest details | done | honeypot, idempotency key, consent checkbox, contact validation |
| S05 | Booking confirmed / manage | done | ICS download, cancel with confirm, cut-off respected, request state ("Aún no es una reserva confirmada") |
| S04 | Deposit | not built | by decision: no deposits |
| S10, S15 | Waitlist | not built | not in this first cut |
| S11 | Staff sign-in | done | name + 4-digit PIN. Not Supabase magic link (see risks) |
| S12 | Day agenda | done | refresh every 20 s; Sentar, Terminar, No vino, Cancelar, Cambiar mesas; comments and internal notes |
| S13 | New reservation | done | phone / in-person, any minute in the service window, auto or exact tables on the plan, Comentarios + Notas internas |
| S14 | Floor plan | done | live status per table at any date and time; view and select modes; no layout editor |
| (new) | Solicitudes | done | large-party inbox with 24 h deadline, assign tables and confirm |
| (new) | Gestión | done | Abrir fechas, Cerrar fechas, Bloquear mesas, Bloquear zona, all with affected-bookings preview; lists with Quitar |
| S40 | Settings: venue | partial | read-only (zones, combos, seasons, shifts) |
| S41 | Settings: team | partial | read-only list; no PIN reset or add/remove staff screen |
| S06, S23 | Digital menu / editor | not built | next iteration |
| S22 | Dashboard | not built | |
| S24, S25 | Guests list / profile | not built | guest data is stored and used |
| S39, S42, S43, S44 | Website editor, billing, onboarding, multi-venue | not built | |

## What was harder than expected

- **Real bugs found only by the browser test** (all fixed): the wrong-PIN update used a column twice (HTTP 500); the client treated any 401 as "session expired" and reloaded the login page, hiding the "PIN incorrecto" message; the database refused a booking with neither phone nor email (a walk-in with only a name), so the schema rule was relaxed (online bookings still require a contact); the selected calendar day turned unreadable on hover; headings capitalised every word ("28 De Noviembre"); the floor plan shrank labels to about 6 px on phones, so it now scrolls sideways inside its frame.
- **Network**: the environment blocked `registry.npmjs.org` until package managers were allowed in the environment settings (I changed that setting with your approval prompt). npm also needed explicit proxy flags.
- **Next.js 16 / TypeScript 6**: Turbopack refuses a Tailwind preset outside the app folder (copied into `app/` by `npm run tokens`); `baseUrl` is gone from tsconfig.

## Risks and limits (read these)

1. **Staff sign-in is a PIN** (4 to 8 digits; owner and manager 6 to 8, enforced when created). Fine for a shared tablet at the door, weak for owner and manager. Rate limits: 5 wrong tries lock a person for 5 minutes, 12 logins per IP per 10 minutes. Before selling to other venues: Supabase Auth with magic link for owner and manager.
2. **Roles are enforced in the API, not by row level security.** The app connects with one database role that bypasses RLS. The RLS policies in `schema.sql` are written and tested but only protect direct access (Supabase client). Use a least-privilege database role in production.
3. **Audit log** now records who (resolved in the closing pass, see BUG-012). There is still no screen to read it.
4. **Rate limits are in memory**, valid for one server process. Use a shared store if you run several instances.
5. **Email**: the Resend adapter is written but was only exercised in log mode (no API key here). Reminders, retention and sending run from `/api/jobs/tick` (cron configured in `app/vercel.json`; see `DEPLOY.md`).
6. **Staff screens are Spanish only.** Guest screens and emails are es, en, fr, de.
7. **Never run against Supabase yet**: only the local Postgres 16 with a stubbed `auth` schema.
8. **Time zone**: the plan and Nueva reserva screens pass the venue time zone from the server; the Plan page still has `Europe/Madrid` as a constant (fine for the pilot, fix before a venue in another zone).

## Checks

- `npm run typecheck`: clean.
- `npm run build`: passes.
- `npm run test:unit`: 4 of 4.
- `npm run test:e2e`: 23 of 23 (guest booking, large party, cancel, languages, closed days, honeypot, PIN login, staff booking, exact tables and double-booking refusal, agenda actions, plan status, closures with preview, zone closure, table block, roles and cross-origin refusal, request assignment, open dates, desktop layout, jobs, audit, no console errors).
- SQL suites `tests_punta_cala.sql` and `tests_generic.sql`: pass on the final schema.
- Screenshots of the real app (390 and 1440 px) in `clone-screens/`.

## Four additions requested by the owner (2026-11-26)

| area | what exists |
| --- | --- |
| Statistics and no-shows | `/panel/estadisticas` (manager, owner): bookings, covers, attended, no-shows and rate, cancellations, by weekday / service / party size / lead time / source, repeat no-show guests, CSV export. Guest counters (`no_show_count`, `visits_count`) now follow the booking status (they were never updated before). |
| Waiting list | Guest form on the booking page (day full, or link under the hours), staff screen `/panel/espera` (add by phone, notify now, already booked, remove), automatic offers from the scheduled job: oldest first, matching day, party and time window, at most 3 open offers per day, 2 hours to book, link opens the booking page with day and party filled. |
| Digital menu | Staff editor `/panel/carta` (manager edits, host marks sold out), public page `/r/punta-cala/carta` in es/en/fr/de with prices and the 14 EU allergens, printable SVG QR. Photos not built. |
| SMS / WhatsApp | Twilio adapter, channel preference list `NOTIFY_CHANNELS`, one message per event on the first channel the guest can receive; phone-only guests get their confirmation by phone. Not tested against real Twilio (no keys): delivery is logged in development. |

Also: S8 is now 4 modules of 2 seats (10 with the head chairs; pairs and triples can be booked separately, triples are an assumption), and the six-item bottom bar fits at 320 px.

## Closing pass for operation (2026-11-26)

Added: audit author on every change (and Supabase-compatible), 6-digit PINs for owner and manager with an Entrar button, `/privacidad` in 4 languages, automatic anonymisation after `RETENTION_MONTHS`, `/api/health` with configuration warnings, venue pause with a guest notice, printable agenda, reminder gating, `scripts/staff.mjs`, `vercel.json` cron, and the documents `DEPLOY.md`, `GUIA-PERSONAL.md`, `LAUNCH-CHECKLIST.md`, `diff-report.md`.

Tests after the pass: unit 7/7, journey 23/23, critical 46/46, SQL suites pass.

Still open: real email / Twilio delivery, a real Supabase project, real phones outdoors, screen reader pass, legal review of `/privacidad`, edit screens for tables/shifts/seasons, secure email login for owner/manager, menu photos.
