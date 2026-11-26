# Test plan: Farito reservations slice

Date: 2026-11-26. Scope: the flows built in this slice. POS, ordering, stock, staff scheduling, HACCP and marketing flows from `recon.md` (F03, F04, F05, F07, F08, F09, F10) are out of scope until they exist. Nothing here touches any competitor.

How to run (server and local database must be up, see `app/README.md`):

```bash
cd app
NODE_PATH=/opt/node22/lib/node_modules npm run test:e2e        # 23-step journey test (guest + staff), takes screenshots
NODE_PATH=/opt/node22/lib/node_modules npm run test:critical   # races, DST, idempotency, security, a11y, layout (this plan)
npm run test:unit                                              # time helpers
NODE_PATH=/opt/node22/lib/node_modules npm run test:features   # statistics, waiting list, menu, channels (server needs NOTIFY_CHANNELS=whatsapp,sms,email)
psql ... -f ../tests_punta_cala.sql ; psql ... -f ../tests_generic.sql   # SQL engine suites
```

`test:critical` resets booking data in the LOCAL database only and refuses any other `DATABASE_URL`. It runs the rate-limit cases last; restart the server before running it twice within 10 minutes.

## Flows and cases

Case IDs: flow-type-number. H = happy path, E = edge, N = negative.

### F01 Guest books a table (public)

| ID | case | where |
| --- | --- | --- |
| F01-H1 | book for 4 on the terrace: slots grouped by hour, 13:30 to 16:20, confirmation page, email queued and sent | e2e |
| F01-H2 | 4 languages render (es, en, fr, de); language switch keeps the page | e2e |
| F01-H3 | calendar disables closed days; slots API empty for them | e2e |
| F01-E1 | 12 parallel online bookings for the single table that fits 10: exactly one wins | critical |
| F01-E2 | same Idempotency-Key sequentially and in parallel: one reservation, no 5xx | critical |
| F01-E3 | party 10 confirmed with tables, 11 and 40 become requests, 41 / 0 / 2.5 / "abc" refused | critical |
| F01-E4 | same guest double-books the same slot with a new key | critical |
| F01-E5 | two guests share a phone number: each booking keeps its own name | critical |
| F01-E6 | very long name and notes, emoji and accents stored intact or truncated | critical |
| F01-E7 | phone normalisation (+34, 0034, 9 digits, garbage) | critical |
| F01-E8 | double click on submit; two tabs on the last table; offline then retry; slow slots API; refresh mid-flow | critical (UI) |
| F01-E9 | keyboard only up to the details step | critical (UI) |
| F01-E10 | daylight saving: bookings on 27/28 March and 30/31 October keep 13:30 local | critical |
| F01-N1 | bad email, no contact, honeypot, malformed JSON, SQL-looking input, XSS-looking name | e2e + critical |
| F01-N2 | rate limits: bookings, slots, login; X-Forwarded-For spoofing does not bypass them | critical |

### F02 Restaurant handles the day (staff)

| ID | case | where |
| --- | --- | --- |
| F02-H1 | PIN sign-in, agenda, Sentar, Terminar, plan status per table | e2e |
| F02-H2 | staff booking at 16:20 with comments and internal notes; exact tables; double booking refused | e2e |
| F02-E1 | 8 parallel staff bookings for the same tables: one wins | critical |
| F02-E2 | seating a request that has no table is refused | critical |
| F02-E3 | internal notes and staff data never reach the guest page or public API | critical |
| F02-N1 | wrong PIN message; 5 wrong PINs lock the person; correct PIN while locked is refused | e2e + critical |
| F02-N2 | no cookie, tampered cookie, expired cookie, wrong role | critical |
| F02-N3 | second venue's staff cannot read or change the first venue's data | critical |
| F02-N4 | cross-origin writes refused (login, logout, staff routes) | e2e + critical |

### F11 Large party request

| ID | case | where |
| --- | --- | --- |
| F11-H1 | over 10: pending, no table, 24 h follow-up, request page and email; staff assign tables and confirm | e2e |
| F11-E1 | boundary 10 / 11 / 40 / 41 | critical |

### F12 Manual controls (Gestión)

| ID | case | where |
| --- | --- | --- |
| F12-H1 | close a day, close one zone, block tables with affected preview, open a Tuesday | e2e |
| F12-E1 | blocked tables disappear from online slots; a closed venue day has no slots | critical |
| F12-E2 | invalid open-dates and block payloads are refused | critical |
| F12-N1 | cancel cut-off: too late is refused, button hidden, cancelling twice is harmless, unknown token 404 | critical |
| F12-N2 | host cannot open dates or remove openings; read-only role cannot write | e2e + critical |

### F13 No-show statistics

| ID | case | where |
| --- | --- | --- |
| F13-H1 | totals, no-show rate, breakdowns and repeat guests for a known history | features (S-API), tests_features.sql F2 |
| F13-H2 | counters follow the booking status, including undoing a mistaken no-show and cancelling a no-show | tests_features.sql F1, features (S-UI) |
| F13-E1 | impossible dates, reversed range, range over 13 months, unknown venue | features |
| F13-N1 | host and anonymous cannot read; CSV neutralises spreadsheet formulas, has BOM | features (S-API, S-CSV) |

### F14 Waiting list

| ID | case | where |
| --- | --- | --- |
| F14-H1 | guest joins from a full day and from the link below the hours; same person twice keeps one entry | features (W-API, W-UI) |
| F14-H2 | nothing offered while full; a cancellation opens a table; offered once by the preferred channel; no duplicate on the next run; at most 3 open offers per day | features (W-JOB), tests_features.sql F3 |
| F14-H3 | message link opens the booking page with day and party; entry becomes booked when the guest books; offer expires | features (W-LINK, W-BOOKED), tests_features.sql F3 |
| F14-N1 | no consent, no contact, bad email, party over 10, past or far date, bad time window, honeypot, array body | features (W-API), tests_features.sql |
| F14-N2 | staff: add, offer, booked, remove; closed entries cannot change; unknown id 404; cross-origin 403; audit has an author | features (W-STAFF) |
| F14-I1 | form and link in en, fr, de | features (W-I18N) |

### F15 Digital menu

| ID | case | where |
| --- | --- | --- |
| F15-H1 | manager creates category and dish; price in cents; unknown allergens dropped; order up/down | features (M-API, M-ORDER) |
| F15-H2 | public page in es/en/de with allergens, prices, sold-out; fallback to Spanish; venue page links to it | features (M-PUBLIC) |
| F15-H3 | editor flow in the browser; host sees no edit controls; host can mark sold out | features (M-UI, M-API) |
| F15-N1 | price text, negative, huge, empty; no Spanish name; unknown category; host cannot edit or delete; HTML in a name is escaped | features (M-API, M-PUBLIC, M-DELETE) |
| F15-H4 | QR is an SVG that points at the public menu | features (M-QR) |

### F16 SMS / WhatsApp / email channels

| ID | case | where |
| --- | --- | --- |
| F16-H1 | phone-only booking confirmed by WhatsApp, email when given | features (C-CONFIRM) |
| F16-H2 | reminder 24 h: one per booking, preferred channel, never twice, even if the channel list changes | features (C-REMIND), tests_features.sql F4 |
| F16-N1 | a message for a cancelled booking is not sent | features (C-CANCEL) |
| F16-M1 | delivery through real Twilio | manual (M6) |

### Cross-cutting

| ID | case | where |
| --- | --- | --- |
| X-A11Y | axe (WCAG 2 A/AA) on every screen, mobile and desktop, light and dark | critical |
| X-LAYOUT | no horizontal scroll at 320, 390, 768, 1440 | critical |
| X-5XX | no response with status 500 or above during any UI test; no console errors | both |
| X-SEC-HDR | security headers (frame-ancestors / X-Frame-Options, nosniff, referrer policy) | critical |
| X-COOKIE | session cookie is HttpOnly, SameSite=Lax | critical |
| X-LEAK | public booking API never returns email, phone or staff notes | critical |

## Manual checklist (cannot be automated here)

| ID | check | status |
| --- | --- | --- |
| M1 | confirmation email arrives with a real Resend key and a verified sender domain; links open the manage page | not done (no key) |
| M2 | WhatsApp / SMS | built, see M6 |
| M3 | real phone, outdoors in sun: contrast and tap targets on the agenda and plan | to do with the owner |
| M4 | screen reader pass (VoiceOver / TalkBack) on S02 to S05 and S12 | to do |
| M5 | run against a real Supabase project | to do |
| M6 | one real SMS and one real WhatsApp (approved template) to the owner's phone; real email with Resend | to do (needs Twilio and Resend keys) |

## Results (2026-11-26, after fixes)

| suite | result |
| --- | --- |
| `npm run test:unit` | 7 of 7 |
| `npm run test:e2e` (journey) | 23 of 23 |
| `npm run test:critical` (this plan) | 46 of 46 (first run 28 of 41; 12 product bugs and 4 test mistakes found over the whole pass, see `bugs.md`) |
| `tests_punta_cala.sql`, `tests_generic.sql`, `tests_regressions.sql` (each on a fresh database) | pass |
| axe, WCAG 2 A/AA, 24 scans | 0 serious or critical |
| layout, 4 widths x 11 screens | 0 overflow |
| typecheck | clean |

Added in the second pass (statistics, waiting list, digital menu, channels):

| suite | result |
| --- | --- |
| `npm run test:features` | 28 of 28 (found BUG-013 and the empty-price gap; 2 test mistakes of mine) |
| `tests_features.sql` (fresh database) | all pass (35 checks; found the repeat-guest query mismatch) |
| axe on the new screens, 390 and 1440, light and dark | 0 serious or critical |
| layout of the new screens, 4 widths | 0 overflow; bottom bar with six items fits at 320 px |
| re-run after the S8 change (4 modules): unit 7/7, journey 23/23, critical 46/46, other SQL suites | pass |

Total automated cases run in the last full pass: 104 steps (7 + 23 + 46 + 28) plus the four SQL suites. Manual checks M1 to M6 are still open.
