# Farito app (reservations slice)

Next.js 16 + TypeScript + Postgres. Pilot: Restaurante Punta Cala (Cala del Moral, Málaga). Booking rules live in the SQL files one level up; the app calls them.

## Run locally

```bash
cd app
npm install                       # needs registry access
bash scripts/dev-db.sh            # local Postgres 16 on :5433, loads ../schema.sql, ../seed_punta_cala.sql, db/*.sql, creates staff
cp .env.example .env.local        # then set SESSION_SECRET (32+ characters)
npm run build && npm start        # http://localhost:3000
```

Dev PINs (local database only; printed by `dev-db.sh`). On any other database you must set `PIN_OWNER`, `PIN_MANAGER`, `PIN_HOST`. Set `PIN_OWNER`, `PIN_MANAGER`, `PIN_HOST` to choose your own.

## Tests

```bash
npm run typecheck
npm run test:unit
NODE_PATH=/opt/node22/lib/node_modules npm run test:e2e        # journey test + screenshots; server must be running; resets booking data in the LOCAL database only
NODE_PATH=/opt/node22/lib/node_modules npm run test:critical   # races, DST, idempotency, security, accessibility, layout (restart the server between two runs)
```

## Production (Supabase)

1. Run in order on the Supabase database: `../schema.sql`, `../seed_punta_cala.sql` (or your own venue), `db/002_app.sql`, `db/003_layout.sql`.
2. Create staff with `scripts/seed-staff.mjs` (set `PGHOST`, `PGPORT`, and strong `PIN_*`).
3. Environment: `DATABASE_URL`, `SESSION_SECRET`, `BASE_URL`, `RESEND_API_KEY`, `MAIL_FROM`, `CRON_SECRET`, `DEFAULT_VENUE_SLUG`.
4. Schedule `POST /api/jobs/tick` every 5 minutes with `Authorization: Bearer $CRON_SECRET`.
5. Read the risks in `../build-log.md` first (PIN sign-in, RLS bypass, audit actor).

## Layout

- `src/app/r/[slug]`, `src/app/b/[token]`: guest pages (S01 to S05)
- `src/app/entrar`, `src/app/panel/*`: staff area (S11 to S14, Solicitudes, Gestión, Ajustes)
- `src/app/api`: public, auth, staff and job routes
- `src/lib`: database, auth, repo (calls the SQL functions), email, i18n, time
- `src/messages`: es, en, fr, de
- `src/styles`: generated from `../design` with `npm run tokens`
