# Architecture: Farito, reservations slice (A + B), pilot at Restaurante Punta Cala

Date: 2026-11-24. Inputs: `recon.md`, `features.csv`, the owner's three floor plans. Files: `schema.sql`, `seed_punta_cala.sql`, `tests_punta_cala.sql`, `tests_generic.sql`.

**Correction to the earlier version:** I had read "Punta Cala" as Punta Cana (Dominican Republic). It is a chiringuito in Cala del Moral, Málaga, Spain. Everything about the Dominican Republic (timezone, DOP, local payment gateways, Stripe risk) is removed.

## 0. Decisions

| question | answer |
| --- | --- |
| Pilot | Restaurante Punta Cala, Cala del Moral (Rincón de la Victoria, Málaga). 3 zones: Paseo marítimo, Terraza, Salón |
| Then | Optimise it, then sell to other restaurants in Spain. Abroad much later |
| Scope | Reservations first, POS later |
| Money | **No deposits, no booking fees.** No payments code in this phase |
| Stay length | 90 minutes (owner confirmed) |
| Hours | Winter 13/09 to 21/06: Fri to Sun, lunch 13:30-16:30. Summer 22/06 to 12/09: Wed to Sun, lunch 13:30-16:30 and dinner 20:30-23:00. Christmas 21/12 to 10/01: Wed to Sun, lunch only. Guests can be seated until 16:20 (lunch) and 22:50 (dinner, confirmed); the kitchen closes at 23:00. Online times are offered every 10 minutes so guests can pick 16:20 and 22:50. Semana Santa, Carnaval, Semana Blanca and the Ferias vary each year: set by hand with the open/close buttons |
| Booking window | Up to 90 days ahead. All tables bookable online |
| Manual controls required | Open dates, close dates, block tables, block zones, create new reservations with a comments field (section 2c) |
| Large parties | Over 10 people: accept the request and tell the guest we contact them within 24 h |
| Languages | es, en, fr, de |
| Competitor account | None. Real needs come from Punta Cala itself |

## 1. Stack

| layer | choice | why |
| --- | --- | --- |
| Web app | Next.js (App Router) + TypeScript, Tailwind | One codebase for guest pages and staff app |
| Database | Postgres on Supabase | Exclusion constraints, row level security, advisory locks do the hard parts |
| Booking logic | SQL functions (`create_reservation`, `available_slots`, `pick_tables`) | Correctness lives in the database, not scattered in the app |
| Auth | Supabase Auth (email magic link) for staff; guests use a tokenised link | |
| Email | Resend | Confirmation and reminders |
| SMS / WhatsApp | Twilio behind an adapter; start with email + SMS, add WhatsApp when approved | |
| Jobs | Supabase pg_cron + edge function | Outbox, reminders |
| Files | Supabase Storage | Menu photos |
| Hosting | Vercel + Supabase (EU region: data stays in the EU for RGPD) | |
| Mobile | PWA (host uses a tablet or phone at the entrance) | |

One database. No microservices. No payments provider needed now (can be added later behind an adapter if deposits ever matter).

## 2. Punta Cala's room, as modelled

From the plans: **Paseo 26 pax, Terraza 36, Salón 44 = 106 base seats.** The database totals match exactly (checked).

Two concepts the first schema lacked and the plans require:

- **Table** = the smallest bookable unit (a 2-seat module or a single table).
- **Combo** = modules pushed together, bookable as one bigger table. B1 = two 2-seat modules = 4 pax; S4 = three modules, 5 to 8 pax. Booking a combo locks **all** its modules, so a couple cannot be placed on half of it at the same time. A table can be pushed together with chairs added (S1: 4 normal, 6 squeezed), so a combo has its own min and max.

Seeded: 47 tables, 9 combos, 3 zones (`seed_punta_cala.sql`).

| zone | area | tables |
| --- | --- | --- |
| Paseo marítimo | En el Paseo | B1-B4, each 2+2 combo (3-4 pax) |
| Paseo marítimo | En la Acera | A1, A3, A4 (2 pax); A2 as 2+2 combo |
| Terraza | Playa | P1, P3, P5 (4), P2, P4, P6 (2) |
| Terraza | Ventana | V1, V3, V5 (4), V2, V4, V6 (2) |
| Salón | 1ª línea | S1 (2+2, 3-6), S2, S3 (2), S4 (2+2+2, 5-8) |
| Salón | 2ª línea | S5, S7 (2), S6 (2+2, 3-6), S8 (2+2+2, 7-10) |
| Salón | 3ª y 4ª línea | S9-S12 and S13-S16, all 2 pax |

**How a table is chosen:** the guest may pick a zone (Paseo, Terraza, Salón) or "any". The system takes the smallest free single table that fits, otherwise the smallest free combo. Standalone tables are used before modules that belong to a combo, so big combos stay available for big parties as long as possible.

**Partial combos (owner: yes):** S4 and S8 have three modules, so besides the full table (S4: 5 to 8 people, S8: 7 to 10) two adjacent modules can be booked as a table for 3 to 4 (S4 a+b, S4 b+c, S8 a+b, S8 b+c). Booking one pair locks the shared middle module, so the overlapping pair is unavailable; the leftover end module can still seat a couple. Tested.

**Extra seats:** S1 (4 to 6), S4 (6 to 8) and S6 (4 to 6) get their extra seats from chairs at the heads of the table. S8 holds 10 (owner confirmed).

**Weather:** the Paseo and Terraza are outdoors. A closure can target one zone for a date (and optionally one shift), for example "Paseo closed, levante wind". Closed zones disappear from the available slots, Terraza and Salón keep selling. Tested.

**Walk-ins:** staff bookings skip the online limits. Each table (and each combo) has an `online_bookable` flag, so the owner can keep specific tables for people who just show up.

**Large parties (over 10):** the booking is accepted as `pending`, no table is assigned, `needs_followup` is set with a 24 h deadline, and the guest page says "we will contact you within 24 hours to confirm the details". Staff see these in a follow-up list and assign tables when they confirm. Above 40 people is refused (adjustable). The guest still sees the service times so they can choose a day and hour.

## 2b. Opening calendar (seasons and exceptions)

New table `venue_schedules`; each shift belongs to a schedule. For any date the system uses the **active schedule with the highest priority that covers it, and only that one**:

| schedule | dates | priority | shifts |
| --- | --- | --- | --- |
| Invierno | 13 Sep to 21 Jun (repeats yearly, wraps the new year) | 10 | Fri, Sat, Sun lunch |
| Verano | 22 Jun to 12 Sep (yearly) | 10 | Wed to Sun lunch and dinner |
| Navidad | 21 Dec to 10 Jan (yearly) | 50 | Wed to Sun lunch (owner confirmed) |
| Any exception | exact dates, one-off (Semana Santa 2027, Feria 2027...) | 100 | whatever you set |

A weekday with no shift in the winning schedule is closed; it does not fall back to a lower one. So an exception schedule can both open days that normally are closed and close days that normally are open. Plus, **closures** (whole venue, one shift, or one zone) for single days. This is the "button to open and close by dates": the staff screen creates a one-off schedule (open) or a closure (close), no code and no deploy.

Tested on 13 dates around every boundary (20 Dec, 21 Dec, 23 Dec, 10 Jan, 11 Jan, 20 and 22 Jun, 12 and 13 Sep) with the expected number of slots on each.

## 2c. Manual controls (the buttons)

Each button maps to a tested database function, so the staff screens are thin.

| button | who | what it does | database |
| --- | --- | --- | --- |
| **Abrir fechas** | owner, manager | Opens dates that are normally closed, or replaces the hours for a range (Semana Santa, Feria). One call creates the one-off schedule and its shifts | `open_dates()` |
| **Cerrar fechas** | owner, manager, host | Closes a whole day or range, one shift (private event), or one zone (weather) | `venue_closures` |
| **Bloquear mesas** | owner, manager, host | Blocks one or many tables for a time range (broken umbrella, kept for a group). Blocked tables are never offered online and cannot be assigned. If bookings overlap, it refuses and says how many, unless forced | `block_tables()` |
| **Bloquear zona** | owner, manager, host | Whole zone for a date, optionally one shift (a closure with a zone) or for exact hours (block every table of the zone) | `venue_closures`, `block_tables()` |
| **Ver afectados** | all staff | Before saving a closure, lists the reservations it would affect so the host can call or move those guests | `closure_conflicts()` |
| **Nueva reserva** (phone, walk-in, staff) | owner, manager, host | Name, phone or email, party size, date and time, optional zone **or exact tables**, **Comentarios** (guest requests, shown on the booking) and **Notas internas** (never shown to the guest). Skips the 15-minute grid and the online cover cap (any minute inside the service window, so 16:20 works), but never double-books a table | `create_reservation()` |
| **Asignar / cambiar mesas** | owner, manager, host | Confirm a large-party request (over 10) or move a booking to other tables | `assign_tables()` |
| **Historial** | owner, manager | Who blocked, closed, opened or edited, and when | `audit_log` |

Roles: owner and manager do everything; host runs the floor (bookings, blocks, closures); staff are read-only. Tested with real database roles.

## 3. Schema

`schema.sql`: **22 tables**. Tenancy (organisations, venues, memberships), room (zones, tables, table_combos, table_combo_members, table_blocks), calendar (venue_schedules, service_shifts, venue_closures), guests, reservations, reservation_tables (the lock rows), waitlist, three menu tables, outbox messages, webhook events, audit log, subscriptions.

- **Times** are `timestamptz` in UTC; shift rules are local wall-clock times converted with the venue timezone, so 20:00 stays 20:00 across the Spanish daylight-saving change (tested: 2027-03-28, 20:00 local is 18:00Z).
- **Access:** row level security on every table, keyed by `org_id` and role (owner, manager, host, staff). The public booking pages never touch tables directly; they call server routes that use the SQL functions.
- **Deletes:** guests are `restrict`, with `anonymize_guest()` for RGPD erasure; venues and orgs cascade.
- **No double booking, two layers:** (1) exclusion constraint on `reservation_tables`: the same module cannot have two overlapping active ranges; (2) a per-venue-per-day advisory lock around the booking.
- **Idempotency:** booking takes an idempotency key; webhooks and messages have unique keys.
- **Money:** `deposit_*` columns exist on reservations but stay unused (default none).

## 4. API

Public (service role, rate limited):

| method path | what it does |
| --- | --- |
| GET `/api/public/venues/{slug}` | venue info, zones, languages, policy |
| GET `/api/public/venues/{slug}/slots?date&party&zone` | slots from `available_slots()` |
| POST `/api/public/venues/{slug}/reservations` | `create_reservation()` with an `Idempotency-Key`; 409 if the slot was just taken |
| GET `/api/public/reservations/{token}` | guest sees their booking |
| POST `/api/public/reservations/{token}/cancel` | guest cancels (blocked inside the cutoff) |
| POST `/api/public/venues/{slug}/waitlist` | join waitlist |
| GET `/api/public/venues/{slug}/menu` | digital menu with the 14 EU allergens |

Staff (authenticated, RLS):

| method path | who | what |
| --- | --- | --- |
| GET `/api/reservations?date` | host+ | day agenda |
| POST / PATCH `/api/reservations` | host+ | phone and walk-in bookings; change table; seated, completed, no_show, cancelled |
| CRUD `/api/zones`, `/tables`, `/combos`, `/schedules`, `/shifts`, `/closures` | manager+ | room, calendar, open/close by date |
| GET `/api/reservations/followups`, POST `/api/reservations/{id}/assign` | host+ | large-party requests inbox; assign or change tables |
| POST `/api/table-blocks`, DELETE `/api/table-blocks/{id}` | host+ | block or unblock tables (409 with the affected count unless `force`) |
| GET `/api/closures/preview?from&to&zone&shift` | host+ | affected reservations before saving a closure |
| POST `/api/schedules/open-dates` | manager+ | open dates with their shifts in one call |
| GET `/api/audit` | manager+ | change history |
| GET / PATCH `/api/guests` | host+ | CRM |
| POST `/api/guests/{id}/anonymize` | manager+ | RGPD erasure |
| CRUD `/api/menus` | manager+ | menu |
| GET `/api/waitlist`, POST `/api/waitlist/{id}/offer` | host+ | waitlist |

Jobs: send outbox (every minute), queue reminders 24 h before and same-day (every 15 min), waitlist sweep, mark late arrivals, nightly guest stats. Webhooks in: Twilio and Resend delivery events, deduplicated by `(provider, event_id)`.

Only official APIs with our own keys; nothing from any competitor.

## 5. Things that bite

| area | note |
| --- | --- |
| Time zone and DST | Store UTC, convert with the venue zone. Tested. |
| Races | Advisory lock plus exclusion constraint. Tested twice: 8 parallel sessions for one table, and 8 for the single combo that can hold 10 people: always exactly one winner. |
| Combos | A combo that is half-used by couples cannot take a big party; the system never splits a booked combo. Tuning later: hold a combo free for large parties up to X hours before the slot. |
| Walk-in heavy venue | Chiringuitos live on walk-ins. Keep a share of tables unbookable online. |
| Outdoor tables and weather | Zone-level closures; guests with a booking in a zone that gets closed must be moved or told (message flow to build). |
| Seasonality | Yearly schedules plus one-off exceptions (section 2b). The variable-date holidays are set by hand each year. |
| Languages | Guest pages in es, en, fr, de at launch (nl, ru later). Menu fields are per-language JSON; messages are sent in the guest's language. |
| RGPD / LOPDGDD / LSSI | Consent stored with timestamp and source; marketing is opt-in; erasure function; privacy notice on the booking form; EU data region. Have a Spanish professional check the wording before going public. |
| Deliverability | SPF, DKIM, DMARC on the sending domain; WhatsApp needs approved templates. |
| Spam | Rate limit, honeypot, per-email and per-phone limits. |
| Realtime | Supabase Realtime on reservations so two staff see the same agenda. |
| Offline | Not in this phase; needs internet at the entrance. |

## 6. Top risks

1. **Staff adoption.** If the host finds it slower than paper, it fails. The agenda, the new-reservation form and the table block must be faster than a notebook, one-handed on a phone.
2. **Blocking a table that already has a booking.** The system warns and counts, but someone must call the guest; there is no automatic rebooking yet.
3. **Variable holiday dates** (Semana Santa, Ferias, Carnaval) are entered by hand each year. Forgetting means wrong availability; consider a yearly reminder.

## 7. Build order

1. **Vertical slice:** staff login, venue and room setup (from the seed), public booking page, `create_reservation`, staff agenda, confirmation email. Screens S11, S12, S13, S01, S02, S03, S05, S40, S41.
2. **Must-haves:** floor plan view with drag to reassign (S14), zone closures for weather, guest cancels, reminders and reconfirmation, guest list and profile (S24, S25), digital menu and QR (S06, S23), covers and no-show stats (S22).
3. **Should-haves:** waitlist (S10, S15), venue page and embeddable widget (S01, S39), SMS and WhatsApp, multi-venue (for selling later), billing, onboarding wizard.
4. **Could-haves:** no-show risk score, review replies, campaigns.
5. **Fixes** from the pilot and from `replica-entrepreneur`.

POS (S16 to S21) comes after.

## 8. What was tested

Everything was loaded into a scratch Postgres 16 with a Supabase-style auth stub, with the Punta Cala seed (47 tables, 13 combos, 3 schedules, 4 shifts, 3 zones). All of the following passed on the final schema:

- **Layout:** zone seat totals 26 / 36 / 44; a couple gets a single 2-seat table, a 4 gets P1; 6, 8 and 10 get combos S1, S4, S8 with every module locked.
- **Large party:** 11 people is a pending request with no table and a 24 h follow-up; 41 is refused; staff then assigned 6 tables and the request became confirmed.
- **Combos:** 14 couples fit in Salón after S1, S4, S8 are taken, no overlaps; four parties of 4 take S4 a+b, S8 a+b, S1, S6; the lone S4-c module still seats a couple.
- **Calendar:** 13 boundary dates with the expected slot counts (18 slots per winter or Christmas day, 33 per summer day, 0 on closed days); a Christmas Wednesday is bookable; a one-off exception opens a Tuesday and closes the Wednesday after it; whole-day and one-shift closures work.
- **Last seating:** on the 10-minute grid online 16:20 is offered (the last slot), 16:15 is off the grid and refused; staff can enter any minute such as 16:15; 16:30 is outside service.
- **Staff booking:** exact tables, guest comments and internal notes saved; an occupied table is refused.
- **Blocks:** blocking all six 4-seat Terraza tables leaves no table for a party of 4 (online and staff both refused) while a couple still fits; blocking a table with a booking is refused unless forced, and forced reports 1 affected booking.
- **Closure preview:** lists the 2 affected Terraza bookings by name, size and table.
- **Open dates:** one call opens a Tuesday and a staff booking at 16:20 works.
- **Audit:** inserts of reservations, blocks, closures and schedules are logged.
- **Concurrency:** 8 parallel bookings for the single combo that holds 10: 1 wins, 7 refused (rerun on the final schema).
- **Roles:** a stranger sees nothing; a host can block tables and close days but cannot change the calendar or the venue; staff are read-only; the owner can change the calendar.
- **Generic engine** (`tests_generic.sql`): idempotent retry, guest dedupe, party and slot rules, cover cap, overlap constraint, cancel frees the table, DST.

Not tested: Supabase's real `auth` schema, large data volumes, the message jobs (not written yet), anything in the web app. The audit trigger only logged inserts in my run because the tests did not update rows through it; updates and deletes are untested.

## 9. Decisions closed and what is left

Closed: dinner last seating 22:50 (kitchen closes 23:00); guests see 16:20 and 22:50 (10-minute steps); variable holiday dates entered by hand each year; working name **Farito** (provisional).

Left:
1. **Brand check for Farito:** OEPM trademark search and domain availability (farito.es, farito.app, getfarito.com) at a registrar. I cannot check them from here. A restaurant named "El Farito" also exists elsewhere in Spain, so keep the product name without "El".
2. **With 10-minute steps a day shows 18 lunch times (33 on summer days).** The guest screen should group them (for example by hour) rather than list them flat; this is a design decision for the next step.
