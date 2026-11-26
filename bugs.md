# Bugs: Farito reservations slice

Date: 2026-11-26. Found with `app/tests/e2e/critical.mjs` (and earlier by `run.mjs`, listed at the end). All reproduced, all fixed, each with a test that failed first and passes now. The project is not a git repository yet, so "fixed in" names the files; run `git init` before the first deploy.

| ID | sev | title | status |
| --- | --- | --- | --- |
| BUG-001 | S3 | Parallel retries with the same Idempotency-Key: one of them gets HTTP 500 | fixed |
| BUG-002 | S3 | An online guest can book the same time twice under the same name | fixed |
| BUG-003 | S3 | A large-party request with no table can be "seated" through the API | fixed |
| BUG-004 | S4 | A JSON array as request body is treated as an object (422 instead of 400) | fixed |
| BUG-005 | S3 | No anti-clickjacking, nosniff or referrer headers | fixed |
| BUG-006 | S3 | Rate limits bypassed by writing a fake `X-Forwarded-For` | fixed |
| BUG-007 | S2 | Two people sharing a phone number: the second booking shows the first person's name | fixed |
| BUG-008 | S3 | Accessibility: invalid ARIA grid on the calendar (critical), label does not contain visible text on language buttons, plan tables and one banner (serious) | fixed |
| BUG-009 | S3 | Ajustes page scrolls sideways at 320 px | fixed |
| BUG-010 | S3 | A booking made for tonight got its 24-hour reminder minutes after the confirmation | fixed |
| BUG-011 | S3 | A paused venue looked "not found" to guests and broke the staff agenda | fixed |
| BUG-012 | S2 | The audit trail recorded no author (and would still record none on Supabase) | fixed |
| BUG-013 | S3 | An impossible date such as 2026-02-30 gave HTTP 500 on public and staff routes | fixed |
| BUG-014 | S3 | Guest no-show and visit counters were never updated | fixed |

---

## BUG-001 · S3 · Parallel retries with the same Idempotency-Key give a 500

**Steps:** send 6 `POST /api/public/venues/punta-cala/reservations` at once with the same `Idempotency-Key` and the same body.
**Expected:** every call returns 201 with the same token; one booking.
**Actual:** `201, 500, 201, 201, 201, 201`. The key check in `create_reservation` ran before the per-day lock, so two calls passed the check, and the second insert hit the unique index.
**Evidence:** test `F01-E2 idempotency: 6 parallel requests…` (failed, now passes); server log "duplicate key value violates unique constraint".
**Why it matters:** a phone on a bad connection retries; the guest would see an error although the booking exists.
**Fix:** `schema.sql`, `create_reservation`: re-check the key right after taking the lock. Regression: `tests_regressions.sql`, e2e.

## BUG-002 · S3 · Same guest, same time, new key: two bookings

**Steps:** book 14:00 for 2 as "Doble Reserva" (email doble@example.com) twice with different Idempotency-Keys.
**Expected:** second is refused.
**Actual:** both created, two tables held.
**Fix:** online sources (web, widget, google) get `duplicate_booking` (HTTP 409) when the same guest and the same name already hold an overlapping active booking. Staff can still book two tables on purpose. New guest message in es, en, fr, de (`err.duplicate`).
**Limit:** the match is on the name as typed, case-insensitive. A different spelling gets through (see "To check").

## BUG-003 · S3 · A large-party request can be seated without a table

**Steps:** `PATCH /api/staff/reservations/{id}` with `{"action":"seat"}` on a pending request (no tables).
**Expected:** 409.
**Actual:** 200, status `seated`, zero tables, so the plan shows nothing and the agenda says seated.
**Fix:** `seat` is allowed only from `confirmed`. A request becomes confirmed by assigning tables.

## BUG-004 · S4 · JSON array body accepted as an object

`POST` with body `[1,2,3]` returned 422 "name" instead of 400. **Fix:** `body()` rejects arrays.

## BUG-005 · S3 · Missing security headers

**Actual:** no `X-Frame-Options` / `frame-ancestors` (the PIN pad could be framed by another site), no `nosniff`, no `Referrer-Policy` (the secret token in `/b/{token}` could leak to other sites through the Referer header).
**Fix:** `next.config.mjs` sets `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `nosniff`, `strict-origin-when-cross-origin`, `Permissions-Policy`, `COOP`.
**Not done:** a full script CSP (needs nonces with Next.js). Listed below.

## BUG-006 · S3 · Rate limits bypassed with a fake `X-Forwarded-For`

**Steps:** 14 booking requests with `X-Forwarded-For: 6.6.6.N, 203.0.113.7` (N changes).
**Expected:** limited after 10 per minute.
**Actual:** all 14 accepted: the limiter keyed on the first (attacker-controlled) entry.
**Fix:** key on the LAST entry, the one the platform's own proxy appends. Unit test `rate-limit.test.ts`; e2e case.
**Limit:** this relies on a trusted proxy in front (Vercel and most hosts). With no proxy header everyone shares one bucket.

## BUG-007 · S2 · Shared phone number: wrong name on the second booking

**Steps:** book as "Ana Compartida" with phone 611 555 000, then as "Pedro Compartido" with the same phone.
**Expected:** agenda shows Ana and Pedro.
**Actual:** guests are matched by phone, so both bookings showed **Ana Compartida** (agenda, plan, closure and block previews). Real life: couples, families and offices share one number; staff would greet or call the wrong person.
**Fix:** `reservations.guest_name` stores the name given for that booking; agenda, requests, plan and previews use it. `anonymize_guest` now also clears it on every booking (RGPD).
**Evidence:** `agenda names: Doble Reserva | Doble Reserva | Ana Compartida | Ana Compartida` before; both names now. `tests_regressions.sql`.

## BUG-008 · S3 · Accessibility (axe, WCAG 2 A/AA, 390 and 1440, light and dark)

| finding | impact | where | fix |
| --- | --- | --- | --- |
| `role="grid"` / `columnheader` without rows and cells | critical | calendar on S02 | plain group; weekday letters hidden from assistive tech (each day has a full label) |
| accessible name does not contain visible text (ES / EN / FR / DE) | serious | language buttons, every guest page | `aria-label="ES · Español"` |
| same | serious | "1 solicitud por confirmar" link on the agenda | removed the aria-label, the text is the name |
| same | serious | every plan table (S13, S14, Gestión, assign) | the interactive shape has the full aria-label; the drawn labels are a separate hidden layer |

After the fix: 0 serious or critical findings on every screen (24 scans). Automated checks catch roughly a third of real accessibility problems; the manual screen reader pass (M4) is still open.

## BUG-009 · S3 · Ajustes overflows at 320 px

The shifts table pushed the page 53 px wider than the screen. **Fix:** wrapped in a scrollable, labelled region like the other tables. Test `X-LAYOUT` (4 widths, 11 screens).

## BUG-010 · S3 · Reminder right after the confirmation

**Steps:** book for 8 hours from now; run the scheduled job.
**Expected:** only the confirmation email.
**Actual:** `queue_reminders()` queued a "24 h reminder" because the booking was inside the next 24 hours, so the guest got two emails within minutes.
**Fix:** reminders only for bookings made more than 25 hours before they start. Test in `tests_regressions.sql` (queued: 1 of 2).

## BUG-011 · S3 · Pausing the venue

**Steps:** `update venues set status = 'paused'`.
**Expected (and promised in the runbook):** guests see "we are not taking online bookings, call us"; staff keep the agenda.
**Actual:** the public page returned "not found" and the staff API returned `no_venue`, so the agenda broke too.
**Fix:** paused venues are still loaded; guest pages show a notice with the phone number and no booking button; the booking function still refuses. Test `OPS pausing the venue`.

## BUG-012 · S2 · Audit trail without an author

**Found while:** closing the known risk "audit log has no actor". First attempt did not work (the request context was set in a helper and did not reach the route); the test `X-AUDIT` caught it.
**Also found:** Supabase's `auth.uid()` reads `request.jwt.claims` / `request.jwt.claim.sub`, not the setting used in my local stub, so it would have shown no author in production even after the first fix. The local stub now behaves like Supabase.
**Fix:** each staff route attributes its writes to the signed-in staff member through a transaction-local setting; creation, update and deletion are all logged with the person. Test: owner closes a day, host blocks a table, owner deletes the closure: three audit rows with the right person.

---

## BUG-013 · S3 · Impossible dates give a 500

**Steps:** `GET /api/public/venues/punta-cala/slots?date=2026-02-30&party=2` (also open-days, agenda, closures, open-dates, the new statistics).
**Expected:** 400. **Actual:** 500. The validator used `Date.parse`, which accepts 30 February as 2 March, and Postgres then rejected the value.
**Fix:** `isDate` now round-trips the date. Found by the statistics tests; regression cases in `features.mjs` (slots, open-days, stats).

## BUG-014 · S3 · No-show counters never updated

`guests.no_show_count` and `visits_count` existed in the schema but nothing changed them, so "who does not show up" could not be answered. **Fix:** trigger on `reservations.status` (also undoes a mistaken no-show); backfill in `004_features.sql`. Tests: `tests_features.sql` F1, `features.mjs` S-UI.

## Found earlier by `run.mjs` (fixed, listed in build-log.md)

Wrong-PIN SQL error (500); wrong-PIN message hidden by a page reload; walk-in guest with no contact refused by the database; selected calendar day unreadable on hover; headings with every word capitalised; plan labels 6 px on phones.

## Test-suite corrections (my mistakes, not product bugs)

The party helper clicked "+" one time too many; two phone numbers I generated were invalid; one slot index was out of range; a rate-limit case locked the host account for the next run; I expected a 400 where 422 is also right for a bad party size. Fixed in the tests.

## To check (not reproduced as bugs, or a decision is needed)

1. **Name-based duplicate guard** can be bypassed by a different spelling ("Ana" vs "Ana G."). Acceptable for the pilot; a stricter rule (same contact + overlapping time) would also block two families sharing a number.
2. **No-show can be marked on a booking in the future** (S4). Decide whether to allow it only after the start time.
3. **Rate limiting is per server process** and needs a trusted proxy header; use a shared store before running several instances.
4. **Full Content-Security-Policy** with script nonces is not set (only `frame-ancestors`).
5. **A refresh in the middle of the booking form restarts at step 1.** By design; persisting the state is a product choice.
6. **PIN**: owner and manager now need 6 to 8 digits; still weaker than an email sign-in (see build-log).
7. **Email**: sending through Resend was never exercised with a real key (manual check M1).
8. **Concurrency** was tested against one server instance and one Postgres. The advisory lock and exclusion constraint are in the database, so more instances should behave the same, but it was not tested.
9. **Real devices**: sunlight contrast and tap targets on a phone outdoors (M3) are untested.
