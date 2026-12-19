# Life Dashboard: 2027

A private, single-user dashboard for the year 2027. It pulls together health, fitness, running, food, sleep, mood, goals, wins, work, paychecks, spending, savings, net worth, music, media and travel. Data either syncs on its own from the services you already use or takes about five seconds to log by hand: you tell Claude what you ate, tap an iPhone Shortcut, or forward an email.

It will live at **`life.<your-domain>`** as its own Vercel project, set up the same way as `nyc.<your-domain>` (`../nyc_travel`) and the wedding site (`../wedding`).

> **Status: Phase 0 built** (Dec 2026). Login, the Today and Settings pages, quick capture (REST for Shortcuts, plus an MCP server with OAuth for Claude), and Strava, Spotify, Last.fm and Letterboxd adapters run locally. Not deployed yet. The roadmap is in [`docs/PLAN.md`](docs/PLAN.md).

---

## Documents

| Doc | What's in it |
|---|---|
| [`docs/PLAN.md`](docs/PLAN.md) | Vision, principles, architecture, auth/privacy model, phased roadmap with dates, open decisions |
| [`docs/WIDGETS.md`](docs/WIDGETS.md) | Every page and widget (~150), grouped by area, each tagged with priority and data source |
| [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md) | Every third-party source (~70): API access as of **Dec 2026**, auth, cost, sync method, gotchas |
| [`docs/QUICK_CAPTURE.md`](docs/QUICK_CAPTURE.md) | The "add data easily" layer: REST ingest API, the MCP server for Claude, iOS Shortcuts, email-in, NFC, the meal logger |
| [`docs/TRACKING_IDEAS.md`](docs/TRACKING_IDEAS.md) | What else is worth tracking in 2027, and the lowest-effort way to track each thing |
| [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) | Database design: tables, how the sources map onto them, retention, the AI-allowed flag |
| [`supabase/migrations/001_life_core.sql`](supabase/migrations/001_life_core.sql) | Core schema (37 tables). `002` adds OAuth + capture, `003` the pg_cron sync schedules, `004` Letterboxd |
| [`CLAUDE.md`](CLAUDE.md) | Guidance for Claude Code sessions in this repo |

---

## At a glance

```
                    ┌────────────────────── life.<domain> (Vercel, Next.js) ──────────────────────┐
  Wearables ───────►│  /api/sync/*      pull + webhook receivers (Strava, Garmin/Oura, Spotify…)  │
  Banks (SimpleFIN)►│  /api/ingest/*    REST quick-capture (Shortcuts, email, NFC, curl)          │
  Apple Health ────►│  /api/mcp         MCP server → Claude app ("log: chipotle bowl, extra chx") │
  You, via Claude ─►│  /api/cron/*      scheduled syncs, rollups, weekly review                   │
                    │  /(dashboard)     the widgets, private behind Supabase Auth                 │
                    └───────────────────────────────┬────────────────────────────────────────────┘
                                                    ▼
                                    Supabase Postgres (life_* tables, RLS on,
                                    server-only access) + Storage (photos, pay stubs)
```

**Stack** (same as the sibling projects): Next.js App Router · TypeScript · Tailwind v4 · Supabase (Postgres, Auth, Storage, pg_cron) · Vercel (hosting and cron) · Anthropic TypeScript SDK (meal parsing, pay stub extraction, weekly reviews) · `mcp-handler` (the MCP server) · Recharts plus hand-written SVG for the charts · MapLibre GL for run maps (reused from nyc_travel).

---

## What it tracks

- **Body:** sleep, HRV, resting HR, readiness/recovery, steps, weight and body composition, VO2 max, blood work, glucose (optional), illness and injuries
- **Training:** every run (Strava → Garmin), training load, PRs, race calendar, shoe mileage, strength sessions with sets and reps (Hevy), mobility, yearly mileage goal
- **Fuel:** meals logged in plain English or from a photo, macros, protein target, water, caffeine, alcohol, supplements
- **Mind:** daily check-in (mood, energy, stress), journal, gratitude, meditation, screen time
- **Goals and wins:** yearly goals → quarterly key results → weekly targets, habit streaks, a log of wins and accomplishments, a brag doc
- **Work:** hours, deep-work blocks, meetings load, shipped work, an accomplishments log for performance reviews
- **Money:** paychecks (gross → net, taxes, 401k), cash flow, spending by category, subscriptions and recurring bills (the Rocket Money part), budgets, savings rate, net worth, investments, sinking funds
- **Life:** music listening (Spotify → Last.fm), books, movies and shows, travel and places, people and relationships, a photo of the day, weather context
- **Year in review:** a "2027 Wrapped" page that builds itself as the year goes

---

## Development

```bash
npm install
npm run db:start              # local Supabase in Docker (migrations apply; Google sign-in if configured)
cp .env.example .env.local    # paste the local URL/keys from `supabase status`, set LIFE_OWNER_EMAIL,
                              # TOKEN_ENCRYPTION_KEY and CRON_SECRET (openssl rand -base64 32)
npm run dev                   # http://localhost:3000
```

Sign-in is **Google** (or an emailed magic link as backup) through Supabase Auth, and only `LIFE_OWNER_EMAIL` gets in. Anyone else is signed out, and an account their attempt just created is deleted, since the auth project is shared with the wedding site. Locally, create the owner in Supabase Studio (Authentication → Add user) and use the magic link (emails land in Mailpit at http://127.0.0.1:54324). For local Google sign-in, see `[auth.external.google]` in `supabase/config.toml`. Then use **Settings** to create an API key for Shortcuts ([`docs/SHORTCUTS.md`](docs/SHORTCUTS.md)) and to connect Strava, Spotify and Last.fm.

Checks: `npx next typegen && npx tsc --noEmit`, `npm run lint`, `npm run build`.

**Hosted database:** this app shares the wedding Supabase project (every object is prefixed `life_`, as `nyc_travel` uses `trip_`). Run `supabase/migrations/*.sql` in order in the SQL editor. **Don't use `supabase db push`**: the wedding project has its own migration history, including a `001`, so the push would skip this app's files. In that project's Authentication settings, enable the Google provider and add `https://life.<your-domain>/auth/callback` to the redirect URLs. For the frequent syncs in `003_schedules.sql`, add two Vault secrets (SQL editor):

```sql
select vault.create_secret('https://life.<your-domain>', 'life_site_url');
select vault.create_secret('<same value as CRON_SECRET>', 'life_cron_secret');
```

See [`docs/PLAN.md` → Setup](docs/PLAN.md#setup-checklist) for the full checklist, including adding the `life.` subdomain in Vercel.

## Deploy

1. Push to GitHub (`smtsuchi/life_dashboard`) and import it into Vercel as a new project (preset: Next.js).
2. Add the environment variables from `.env.example`.
3. Under **Settings → Domains**, add `life.<your-domain>`. If the domain's DNS is already on Vercel, it connects by itself, just like `nyc.`.
4. Each integration's OAuth redirect URL is `https://life.<your-domain>/api/connect/<provider>/callback`.
