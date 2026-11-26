# Recon map: combined restaurant platform (working name: "Farito")

Date: 2026-11-24. Method: public marketing and pricing pages only, read once each. No accounts, no logins, no app code, no network inspection. Because nothing was seen from inside the apps, **everything below about screens, flows and the data model is inferred from marketing copy and is lower confidence than a recon done with the user's own account.** Treat it as a starting hypothesis.

## 1. Scope

| question | answer |
| --- | --- |
| App / platform | One product merging six restaurant-software products. Web app for staff and owners, public web pages for guests, PWA for staff phones. Native apps later. |
| Slice | Core loop first: **guest books a table, restaurant runs the service, guest data is kept and brought back**. Everything else is staged modules. |
| Who for | **Corrected 2026-11-24:** the pilot is **Restaurante Punta Cala**, a chiringuito in Cala del Moral (Rincón de la Victoria, Málaga, Spain), with three zones: Paseo marítimo, Terraza, Salón (floor plans supplied by the owner; see `seed_punta_cala.sql`). Once working and optimised, sell to other restaurants in Spain; much later, abroad. No deposits or fees for reservations. (An earlier version of this file assumed Punta Cana, Dominican Republic: wrong.) |

### The seven you listed
| product | what it is | role in the merge |
| --- | --- | --- |
| CoverManager (CM) | Reservations, deposits, guest CRM, waitlist, AI phone agent. 36,000+ restaurants claimed. | Reservations and guest data |
| Qamarero (QA) | All-in-one: POS, waiter app, KDS, QR ordering, reservations, delivery, CRM, marketing, stock, shifts, HACCP, invoicing. 3,000+ restaurants. | Broadest feature set, the benchmark |
| Platomico (PL) | POS, KDS, kiosk, web ordering, own-fleet delivery, analytics. Per-venue plans. | POS and ordering |
| Kavuo (KV) | Restaurant website generated from a Google listing, digital menu, reservations, AI voice receptionist. Flat fee, no commission. | Website and menu |
| Kokoro (KK) | Back-office: digital HACCP, time clock, scheduling, purchasing, training, internal comms. Two apps (Ops, Team). | Compliance and workforce |
| Yurest (YU) | Back-office: purchasing, stock, recipe costing, delivery-note OCR, finance, HR, central kitchen, AI assistant. 1,800+ restaurants. | Costs and purchasing |
| **ZeroCode** | **Not a restaurant product.** It is a software development agency (custom apps, AI-assisted dev). Nothing to clone. Excluded from the feature matrix. | none |

Corrections found while mapping: `sites.yurest.com` returns 404; Yurest's real site is `www.yurest.com`.

**Honest warning:** merging six products is not one project. Qamarero alone already covers most of it. See section 9.

## 2. Sources

| source | URL | gave |
| --- | --- | --- |
| Yurest product page | https://www.yurest.com/gestion-de-producto/ | modules, FAQ, plan names, implementation times |
| Qamarero home | https://qamarero.com/ | product areas, claims |
| Qamarero pricing | https://qamarero.com/precios/ | full per-plan feature list (best single source) |
| Kavuo home | https://www.kavuo.app/ | website builder flow, plans, voice add-on |
| Kokoro home | https://www.kokoroai.es/ | five modules, two apps, plans |
| Platomico home | https://www.platomico.com/ | modules, FAQ, tax status |
| Platomico pricing | https://www.platomico.com/pricing | plans, delivery connection pricing |
| CoverManager home | https://www.covermanager.com/es | segments, claims |
| CoverManager pricing | https://www.covermanager.com/es/precios | plan comparison, add-ons |
| ZeroCode home | https://www.zerocode.la/es | agency; excluded |

Not read (next pass if you want more depth): each product's help centre and changelog, Qamarero's per-feature pages (`/software-reservas-restaurantes/`, `/tpv/`, etc.), app store listings for Qamarero/Kokoro Team/CoverManager, public walkthrough videos. Those would raise confidence on screens and flows.

## 3. Screen inventory (inferred)

`ID | screen | how you get there | purpose | key components | states to build`

### Guest-facing
| ID | screen | route | purpose | key components | states |
| --- | --- | --- | --- | --- | --- |
| S01 | Restaurant public site | `/r/{slug}` | Info, menu, book | hero, hours, gallery, menu, book CTA, language switch | closed, no photos, mobile |
| S02 | Booking: pick date/party/time | `/r/{slug}/book` | Find a slot | date picker, party size, slot chips, zone choice | no slots, slot taken, closed day |
| S03 | Booking: guest details | same flow | Name, contact, notes, allergies | form, consent checkbox | validation error, slot expired |
| S04 | Booking: deposit / card guarantee | same flow | Take guarantee | Stripe card element | declined, 3-D Secure |
| S05 | Booking confirmed / manage | `/b/{token}` | Confirm, change, cancel | summary, add to calendar, cancel button | cancelled, past, too late to cancel |
| S06 | Digital menu | `/r/{slug}/menu`, QR | Browse dishes and allergens | category tabs, item cards, allergen icons, language | out of stock item, empty category |
| S07 | QR order and pay | `/t/{table-token}` | Order and pay at table | cart, modifiers, tip, Stripe pay | order sent, payment failed |
| S08 | Online order (pickup/delivery) | `/r/{slug}/order` | Order for later | menu, cart, address, zone check, time slot | outside zone, below minimum, closed |
| S09 | Order tracking | `/o/{token}` | Status | status steps | cancelled |
| S10 | Join waitlist | link | Join a queue | party size, phone | offered table, expired |

### Staff: front of house
| ID | screen | purpose | key components | states |
| --- | --- | --- | --- | --- |
| S11 | Login / PIN pad | enter | email form, PIN pad | wrong PIN, locked |
| S12 | Reservations agenda | day view of bookings | timeline, covers per shift, status chips, quick confirm | empty day, full, offline |
| S13 | New / edit reservation | phone bookings | form, table suggest | conflict warning |
| S14 | Floor plan (live) | seat and manage tables | table shapes, status colours, drag assign | no plan yet |
| S15 | Waitlist | manage queue | list, notify button | empty |
| S16 | POS: table map | choose table | map, open orders | no tables |
| S17 | POS: order screen | take order | menu grid, ticket, modifiers, send to kitchen | item unavailable |
| S18 | POS: payment | split and pay | split controls, tip, cash/card | partial payment, refund |
| S19 | Waiter handheld view | same as S16-S17 on phone | compact layout | |
| S20 | KDS | kitchen tickets | tickets by age, bump button, station filter | no orders, late order red |
| S21 | Cash register open/close | till control | counts, difference | mismatch |

### Staff: back office
| ID | screen | purpose | key components |
| --- | --- | --- | --- |
| S22 | Dashboard | today and period summary | sales, covers, no-shows, top items |
| S23 | Menu manager | edit menu | tree, item editor, modifiers, allergens, availability |
| S24 | Guests list | CRM | table, segments, search |
| S25 | Guest profile | one guest | visits, spend, notes, allergies, consents |
| S26 | Campaigns | email/SMS/WhatsApp | audience builder, template, schedule, results |
| S27 | Promotions and loyalty | rules | code list, stamp card config |
| S28 | Reviews | read/reply | list, reply box, AI draft |
| S29 | Inventory | stock levels | table, counts, movements, waste |
| S30 | Recipes and costing | dish cost | ingredient list, cost, margin |
| S31 | Suppliers and orders | purchasing | supplier list, order draft, receive |
| S32 | Delivery-note scan | OCR intake | photo upload, parsed lines, price-deviation flags |
| S33 | Shift planner | schedule | week grid, drag shifts, coverage |
| S34 | Time clock and timesheets | working-time register | clock in/out, corrections, export |
| S35 | Absences and holidays | leave | calendar, request/approve |
| S36 | Tasks and checklists | opening/closing | checklist, photo evidence |
| S37 | HACCP | temperature logs and incidents | readings, out-of-range alert, corrective action, inspection export |
| S38 | Analytics | sales reports | filters, charts, export |
| S39 | Website editor | edit site | live preview, colour, photos, sections |
| S40 | Settings: venue | hours, zones, tables, shifts, policies | forms |
| S41 | Settings: team and roles | users, roles, PINs | table, invite |
| S42 | Settings: billing and modules | plan, add-ons | plan cards, Stripe portal link |
| S43 | Onboarding wizard | first run | Google listing search, menu import, hours |
| S44 | Owner multi-venue overview | groups | venue comparison table |

44 screens inferred. Marketing sites do not show error and permission states; those still need designing.

## 4. User flows

```
F01 Guest books a table (the core loop)
    S01 -> S02 pick date/party/time -> S03 details -> (S04 deposit if required) -> S05 confirmed
    edge: no slots (offer waitlist S10), slot taken while filling form, guest timezone vs venue
          timezone, party larger than max, deposit declined, duplicate booking by same email
    happy path clicks to beat: 5

F02 Restaurant handles the day
    S12 agenda -> confirm / edit (S13) -> S14 seat at table -> bill (S18) -> guest marked arrived
    edge: walk-in, double-booked table, no-show marking, late arrival releases table

F03 Guest orders at table
    S07 scan QR -> browse menu -> cart -> send -> pay (Stripe)
    -> S17/S20 order appears at POS and kitchen
    edge: item sold out, table already has an open bill, partial pay, payment fails after send

F04 Waiter takes an order
    S16 pick table -> S17 add items -> send to kitchen -> S20 KDS bump -> S18 pay
    edge: modify after send, void, split bill, move table

F05 Guest orders online
    S08 -> cart -> address/pickup -> pay -> S09 tracking; order lands in POS and KDS
    edge: out of zone, kitchen busy (capacity cap), cancellation and refund

F06 Owner sets up the restaurant
    S43 search Google listing -> import hours/photos -> generate site (S39) -> add menu (S23)
    -> set shifts and tables (S40) -> publish
    edge: listing not found, menu import fails

F07 Cost loop (purchasing to margin)
    S32 scan delivery note -> price deviations flagged -> stock updated (S29)
    -> dish cost recalculated (S30) -> margin shown (S22/S38)
    edge: unrecognised supplier or product, OCR errors, unit conversions

F08 Staff time and scheduling
    S33 build shifts -> publish -> staff see them -> S34 clock in by PIN
    edge: forgotten clock-out, overtime rules, holiday overlap

F09 Food safety daily check
    S36/S37 enter temperature -> out-of-range alert -> incident with corrective action
    -> export inspection file
    edge: missed check reminder, sensor-less manual entry

F10 Win guests back
    S24 segment lapsed guests -> S26 campaign -> booking link -> F01
    edge: unsubscribed guest, no consent, bounce handling
```

## 5. Components (feeds replica-design)

| component | variants | states | used on |
| --- | --- | --- | --- |
| Button | primary, secondary, ghost, destructive | default, hover, disabled, loading | all |
| Input, select, textarea, phone input | | error, disabled | S03, S13, S40 |
| Date and time slot picker | single, range | no availability, selected | S02, S12 |
| Party size stepper | | min/max | S02, S13 |
| Status chip | booking, order, table, shift | colour per status | S12, S14, S20 |
| Floor plan canvas | edit, live | selected, occupied | S14, S16, S40 |
| Kitchen ticket card | by station | on time, late, bumped | S20 |
| POS item tile and ticket line | | unavailable, modified | S17 |
| PIN pad | | wrong, locked | S11 |
| Data table | sortable, filterable | empty, loading | S24, S29, S31, S34 |
| Week schedule grid | | conflict | S33 |
| Chart | bar, line, donut | empty | S22, S38 |
| Modal / drawer / toast | | | all |
| Photo upload / camera capture | | uploading, failed | S32, S36 |
| Stripe card element | | declined | S04, S07, S08 |
| Language switch | ES/EN | | guest screens |

## 6. Inferred data model

Confidence is low to medium: inferred from marketing copy.

```
Organisation   id, name, plan, billing_customer_id                         evidence: pricing pages (per-venue plans)  confidence: high
Venue          id, org_id, name, slug, timezone, currency, address,
               opening_hours, languages                                      evidence: KV site builder, CM multi-venue  confidence: high
User           id, org_id, role, pin_hash, locale                            evidence: KK PIN login, roles               confidence: high
Zone, Table    venue_id, name, capacity, x/y/shape (floor plan)              evidence: CM/QA floor plan                  confidence: high
Shift          venue_id, weekday, start, end, capacity, slot_interval        evidence: KV "aforo por turno"              confidence: medium
Guest          org_id, name, email, phone, language, allergies, notes,
               marketing_consent, total_visits, total_spend                  evidence: CM/QA CRM                          confidence: high
Reservation    venue_id, guest_id, table_id, start_at, end_at, party_size,
               status (pending|confirmed|seated|completed|cancelled|no_show),
               source, deposit_cents, deposit_status, notes                  evidence: CM, KV, QA                         confidence: high
Waitlist entry venue_id, guest_id, party_size, status                        evidence: CM, KV                             confidence: medium
Menu, MenuCategory, MenuItem, Modifier, Allergen
               translations, price_cents, available, station                 evidence: KV, QA                             confidence: high
Order          venue_id, table_id|null, channel (pos|qr|pickup|delivery),
               status, total_cents, tip_cents                                evidence: QA, PL                             confidence: high
OrderLine      order_id, item_id, qty, modifiers, notes, sent_to_kitchen_at  evidence: QA comandero, PL KDS             confidence: high
Payment        order_id, method, amount_cents, stripe_id, status             evidence: QA, PL                             confidence: medium
Ingredient, Recipe, RecipeLine
               unit, current_cost_cents, yield                               evidence: YU escandallos                     confidence: medium
StockMovement  ingredient_id, qty, reason (purchase|sale|waste|count)        evidence: YU, QA                             confidence: medium
Supplier, PurchaseOrder, DeliveryNote, DeliveryNoteLine
               prices, scanned_image                                         evidence: YU OCR, KK Supply                  confidence: medium
Employee, Shift assignment, TimeEntry, Absence
               clock_in/out, geo, status                                     evidence: KK, QA, YU                          confidence: medium
Checklist, ChecklistRun, TemperatureLog, Incident
               reading, in_range, corrective_action                          evidence: KK HACCP, YU                        confidence: medium
Campaign, CampaignSend, Promotion, LoyaltyCard
               audience, channel, status                                     evidence: QA marketing                         confidence: low
Review         source, rating, text, reply                                   evidence: QA, CM                              confidence: low
```

No public API docs were found for any of the seven, so the model above is a guess. Replica-architect will turn it into SQL.

## 7. What cannot be cloned (skip rows in features.csv)

- **Partner deals**: Reserve with Google, Uber Eats / Just Eat / Glovo certified integrations, WhatsApp Business onboarding quirks. These need agreements or approvals. Plan: use an aggregator (e.g. Deliverect-type) or defer.
- **Hardware partnerships**: Revolut and Square terminal integration (PL), reusing a venue's existing printers/tablets (QA).
- **Licensed content**: Kokoro's training courses; any stock photos on the originals' sites.
- **Their customers, data, logos and testimonials.** Never reused.
- **Regional legal duties are not optional if you sell POS in Spain**: Verifactu and TicketBAI (QA supports both; PL has TicketBAI and Verifactu "in development"). This is regulated compliance work, not a feature toggle. Get a gestor/legal review before taking money through a POS.
- **Telephony**: AI voice receptionist needs phone numbers, carrier terms, call recording consent (GDPR).

## 8. Pricing signals (which features matter, because they gate them)

| product | tiers |
| --- | --- |
| QA | Basic 99-119 EUR/mo (POS, waiter app, KDS, QR menu, basic reservations); Growth 141-169 (adds reservations+, CRM, marketing, reviews); Delivery 141-169; Control 141-169 (shifts, stock, costs, HACCP, VeriFactu/TicketBAI); Total 208; phone agent +100; website 250 one-off |
| PL | Starter 69 (POS, KDS, time clock, analytics); Growth 149 (kiosk, web ordering, QR, loyalty); Pro 269 (AI agent, custom reports); delivery connection from 29 + per-order fees; install 399 optional |
| KV | Start 49, Pro 79 (deposits, waitlist, floor plan, own domain), Intelligence 159 (voice 200 min, WhatsApp AI); Black Friday 50% |
| KK | per venue: HACCP Basic 29, Esencial 89, Gestion 199 (all 5 modules + 500 AI credits); 14-day trial |
| CM | Standard / Premium / Performance, price on demand; deposits and card retention are premium/add-on |
| YU | Lite / Planes / Corporate, price on demand; implementation 3 / 30 / 60 days |

Takeaway: the market pays roughly **50-210 EUR per venue per month**. Reservations + website is the cheap entry (49), POS + KDS is the mid (70-100), the full back office pushes past 200.

## 9. Size

| item | count |
| --- | --- |
| Screens | 44 (S01-S44) |
| Flows | 10 (F01-F10) |
| Entities | about 40 tables |
| Features in matrix | 92 (17 must, 36 should, 38 could, 5 skip) |

**Hard parts**
1. **POS + legal compliance + payments** (real-time orders, split bills, cash reconciliation, Verifactu/TicketBAI invoicing, Stripe). Regulated and unforgiving of bugs.
2. **Reservation correctness**: no double booking, capacity per shift, timezone and daylight saving, deposits and refunds, race conditions at peak.
3. **Realtime KDS and offline tolerance** in a kitchen with bad wifi.
Others: delivery-note OCR quality, WhatsApp/SMS deliverability and consent, telephony AI.

**Size: XL if all of it; rescope.** Merging all six products is a multi-year company. Recommended slices:

| slice | contents | size |
| --- | --- | --- |
| A (start here) | Reservations + guest CRM + digital menu + generated website (CM + KV core) | M |
| B | + Floor plan, waitlist, deposits, reminders | M |
| C | + POS, waiter app, KDS, QR ordering (QA/PL core) | L |
| D | + Stock, recipes costing, purchasing, OCR (YU core) | L |
| E | + Staff scheduling, time clock, HACCP (KK core) | M |
| F | + Marketing, loyalty, delivery, AI voice | L |

Slice A is the recommended first target: lowest regulatory risk (no POS fiscal duties), clearest paid value (the "no commission" pitch against TheFork-type platforms), and it feeds every later slice.

## 10. Open questions

See `architecture.md` section 9 (the list that matters now: opening hours, plan inconsistencies, stay length, languages).
