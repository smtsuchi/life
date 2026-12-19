# Plan: Life Dashboard 2027

_Written Dec 18, 2026. Target: data capture working by **Jan 1, 2027**, with the dashboard built out over Q1._

---

## 1. Vision

One private page that answers, at a glance and at any point in 2027:

- **Am I healthy?** Sleep, recovery, weight, food, mood. Which way are they trending?
- **Am I training well?** Mileage, load, PRs, race readiness, strength consistency.
- **Am I on track?** Goals, habits, streaks, wins.
- **Is my money working?** What came in, what went out, what's recurring, what's saved, net worth.
- **What did I do with my year?** Music, books, places, people, accomplishments, all rolled into a "2027 Wrapped" by December.

On top of that, it should be **almost effortless to feed**. Anything that can sync on its own does. Anything that can't takes one sentence to Claude, one tap on the phone, or one forwarded email.

## 2. Principles

1. **Capture first, visualize later.** A day not recorded is lost forever; a missing chart can be built any time. Phase 0 is about ingesting data, not drawing it. Every source keeps its raw payload (`raw jsonb`), so new widgets can be built on old data.
2. **Backfill everything possible.** Strava, Spotify's extended history export, bank transactions (SimpleFIN goes back ~90 days) and Apple Health history all give 2026 baselines, so "vs last year" works from January.
3. **One logging surface per context.** At the desk: Claude (MCP). On the go: iOS Shortcuts or Siri. In the inbox: forward to `log@`. On the fridge or at the gym: NFC tag. Everything ends up in the same tables.
4. **Private by default.** Health and financial data never gets a public read endpoint (unlike nyc_travel, which is read-open). The whole site sits behind auth. Sharing happens through explicit, opt-in public cards.
5. **Adapter pattern for sources.** No Garmin or Oura yet, so every wearable maps into the same normalized `life_metrics_daily` and `life_activities` tables. Switching devices (or wearing both) changes no widget code.
6. **Respect each API's terms.** Strava and Oura restrict using their data in AI features (§7). Each source carries an `ai_allowed` flag, and the AI features (weekly review, correlations narrative, "ask my data") skip sources marked false.
7. **Cheap to run.** Target under **$10/mo** beyond subscriptions you'd have anyway: Vercel Hobby + Supabase Free + SimpleFIN ($15/yr) + Claude API (cents per day).

## 3. Architecture

### 3.1 Repo layout (planned)

```
life_dashboard/
├─ app/
│  ├─ (dashboard)/              # all private pages (middleware-gated)
│  │  ├─ page.tsx               # Today / home
│  │  ├─ [year]/                # /2027 yearly overview (years beyond 2027 keep working)
│  │  ├─ health/ fitness/ running/ food/ mind/ goals/ work/ money/ music/ media/ travel/
│  │  ├─ wrapped/               # 2027 Wrapped
│  │  └─ settings/              # connections, API keys, goals config, export
│  ├─ login/
│  ├─ share/[token]/            # opt-in public cards (e.g. running stats)
│  └─ api/
│     ├─ connect/[provider]/    # OAuth start + callback per integration
│     ├─ sync/[provider]/       # pull jobs (called by cron) + manual "sync now"
│     ├─ webhooks/[provider]/   # push receivers (Strava, Oura, Garmin, Health Auto Export…)
│     ├─ ingest/                # quick-capture REST: meal, entry, workout, win, expense, paystub…
│     ├─ mcp/                   # MCP server (Streamable HTTP) for Claude
│     ├─ email/inbound/         # forwarded-email parser
│     └─ cron/                  # rollups, keep-alive, weekly review, recurring detection
├─ lib/
│  ├─ db.ts                     # server Supabase client (secret key)
│  ├─ auth.ts                   # session + API-key + MCP token checks
│  ├─ crypto.ts                 # AES-GCM encryption for stored OAuth tokens
│  ├─ sources/                  # one adapter per provider → normalized rows
│  │  ├─ strava.ts garmin.ts oura.ts whoop.ts apple-health.ts hevy.ts
│  │  ├─ spotify.ts lastfm.ts simplefin.ts withings.ts …
│  │  └─ types.ts               # SourceAdapter interface
│  ├─ ai/                       # Claude calls: meal parse, paystub extract, categorize, review
│  ├─ nutrition/                # USDA FoodData Central + Open Food Facts lookups
│  └─ metrics/                  # derived metrics: ACWR, streaks, savings rate, correlations
├─ components/widgets/          # one component per widget, all sharing a <Widget> shell
├─ supabase/migrations/
├─ scripts/                     # backfills: strava-backfill, spotify-history-import, apple-health-import
└─ docs/
```

### 3.2 Data flow

| Mechanism | Used for | Why |
|---|---|---|
| **Webhooks (push)** | Strava (new activity), Oura, Garmin (Personal API), Health Auto Export, Withings | Close to real time, no polling |
| **Scheduled pull** | Spotify recently-played, Last.fm, SimpleFIN, Hevy, Whoop, Google Calendar, GitHub | APIs without push |
| **Quick capture** | Meals, mood, habits, wins, expenses, notes, work log | Things only you know |
| **One-off import scripts** | Spotify extended history, Apple Health `export.zip`, Strava bulk export, bank CSVs, Goodreads CSV | Backfill and baselines |

**Scheduling.** Vercel Hobby crons run **at most once a day**, which is fine for rollups and the keep-alive but too slow for Spotify, whose recently-played endpoint holds only the last 50 tracks (about 2–3 hours of listening). Use **Supabase `pg_cron` + `pg_net`** to call `/api/sync/*` every 15–30 minutes. It's free and already part of the Supabase project, and the calls carry a `CRON_SECRET` header. Vercel cron then only does the daily jobs. GitHub Actions on a schedule is the fallback.

### 3.3 Source adapter interface

```ts
interface SourceAdapter {
  id: 'strava' | 'garmin' | 'oura' | 'spotify' | /* … */;
  aiAllowed: boolean;                  // §7: may this data be sent to Claude?
  auth: 'oauth2' | 'api_key' | 'token' | 'none';
  sync(since: Date): Promise<NormalizedBatch>;   // pull
  handleWebhook?(req: Request): Promise<NormalizedBatch>;
  backfill?(from: Date, to: Date): Promise<NormalizedBatch>;
}
type NormalizedBatch = {
  metricsDaily?: MetricDaily[];   // (date, metric, value, unit)
  activities?: Activity[];
  sets?: StrengthSet[];
  listens?: Listen[];
  transactions?: Txn[]; balances?: Balance[];
  raw?: unknown;                  // stored for reprocessing
};
```

Every sync writes a `life_sync_runs` row (status, counts, error, cursor). The **Settings → Connections** page shows a green, yellow or red dot per source with its last sync time.

## 4. Auth, privacy and security

Same building blocks as the wedding site, but stricter, because this data is more sensitive.

| Surface | Protection |
|---|---|
| Dashboard pages | Supabase Auth (email + password or magic link, single user) via `middleware.ts`, as in `wedding/middleware.ts`, but the matcher covers **everything** except `/login`, `/share/*`, `/api/webhooks/*`, `/api/ingest/*`, `/api/mcp`, `/.well-known/*` |
| Ingest API | `Authorization: Bearer <key>`. Keys are created in Settings, **stored hashed**, scoped (e.g. `meal:write`) and revocable. One key per device or Shortcut. |
| MCP server | OAuth 2.1, so the Claude app can add it as a custom connector (`mcp-handler`'s `withMcpAuth`, Supabase Auth as the identity provider). **Quick-start fallback:** a bearer token, which works for Claude Code (header) but not claude.ai's connector UI. |
| Webhooks | Each provider's signature or verify-token check (Strava `hub.verify_token`, Oura HMAC, and so on) plus a per-provider secret path segment |
| Cron | `CRON_SECRET` bearer (same pattern as `wedding/app/api/cron/keep-alive`) |
| Database | RLS on for every `life_*` table, **no policies**, and grants revoked from `anon`/`authenticated`. Only the server's secret key can touch them. The browser never talks to Supabase directly (the nyc_travel pattern). |
| Stored OAuth tokens | Encrypted at the application layer with AES-256-GCM (`TOKEN_ENCRYPTION_KEY` env var), so a DB dump alone doesn't hand over access to your Strava or bank |
| Storage | **Private** buckets (`life-private`) with short-lived signed URLs, not public like `trip-photos` |
| Bank access | Read-only by design (SimpleFIN cannot move money) |
| Search engines | `X-Robots-Tag: noindex` on everything (as in nyc_travel) |
| Export | "Download all my data" (JSON + CSV zip) in Settings, so you're never locked in |

**Supabase project decision.** Recommended: a **new, dedicated Supabase project** for life data (the free tier allows two active projects) rather than reusing the wedding project, as nyc_travel did. That keeps health and finance data separate from wedding guests and lets the free tier's 500 MB go entirely to this. Fallback: the wedding project with the `life_` prefix (the schema is prefixed either way). Either way it needs a keep-alive cron (free projects pause after about a week idle; though with pg_cron syncing every 15 minutes it never goes idle).

## 5. Roadmap

### Phase 0: Foundations and capture (Dec 18 → Dec 31, 2026) 🎯 _must ship before Jan 1_

- [ ] Scaffold Next.js + Tailwind + TypeScript (copy the conventions from `../wedding`)
- [ ] Supabase project, run `001_life_core.sql`, Auth user, private storage bucket
- [ ] Vercel project + `life.<domain>` + env vars; `noindex` headers
- [ ] Middleware auth gate + login page
- [ ] Ingest API keys (create, hash, revoke) + `/api/ingest/{meal,entry,win,workout,expense,note}`
- [ ] **MCP server** with `log_meal`, `log_entry`, `log_win`, `log_workout`, `get_today` → connect it to the Claude app
- [ ] Meal parser (Claude + USDA FoodData Central) for the REST/Shortcut path
- [ ] iOS Shortcuts: "Log meal", "Check in", "Log win", "Log water" (exported and linked from Settings)
- [ ] **Strava**: OAuth, webhook subscription, full backfill (2026 baseline)
- [ ] **Spotify** (Personal tier) + **Last.fm**: connect Spotify scrobbling in Last.fm settings now, so listening history starts accumulating
- [ ] Request the **Spotify extended streaming history** export (takes up to ~30 days; request it today)
- [ ] pg_cron schedules + `life_sync_runs` + a Connections status page
- [ ] Bare-bones **Today** page (proves data is landing)

### Phase 1: Money, goals, daily loop (January 2027)

- [ ] **SimpleFIN Bridge**: accounts, balances, transactions; daily sync
- [ ] Transaction categorization (rules first, Claude for the unknowns) + merchant cleanup
- [ ] **Recurring and subscription detection** (Rocket Money-style) + upcoming bills calendar
- [ ] Budgets per category + monthly cash flow + savings rate
- [ ] Net worth snapshots (daily balances) + manual assets (car, 401k if not linked)
- [ ] **Paychecks**: pay stub PDF upload or forward → Claude extraction → `life_paychecks`; match to the deposit transaction
- [ ] **Goals**: 2027 goals → quarterly key results → auto-progress from metrics where possible
- [ ] Habits with streaks; daily check-in (mood, energy, stress, sleep quality, one line)
- [ ] Wins / accomplishments log + work log
- [ ] Home dashboard v1: Today, This Week, Year progress rings

### Phase 2: Wearable and body (whenever the Garmin or Oura arrives, ~Jan–Feb)

- [ ] Device adapter: **Garmin Personal API** (recommended for a runner, see INTEGRATIONS.md) and/or **Oura OAuth**
- [ ] **Apple Health via Health Auto Export** (catches everything else: steps, weight from any scale, mindful minutes, the iPhone's own data)
- [ ] Sleep, HRV, RHR, readiness widgets; training load (ACWR), VO2 max trend
- [ ] **Hevy** for strength (sets, reps, volume, PRs)
- [ ] Smart scale (**Withings**) if you get one
- [ ] Race calendar + training plan overlay

### Phase 3: Insights (Feb–Mar)

- [ ] Correlations ("you sleep 34 min longer on days you run before 9am", "HRV drops 2 days after 2+ drinks"), computed in SQL and narrated by Claude (only from AI-allowed sources)
- [ ] **Sunday weekly review**, emailed (Resend) and kept on the site: last week's numbers, wins, goal deltas, one suggestion
- [ ] Monthly review + quarterly goal check-in prompts
- [ ] "Ask my data" chat (Claude + read-only SQL tools over the allowed tables)
- [ ] Anomaly alerts (unusual spend, RHR spike = maybe getting sick, a missed streak)

### Phase 4: Life and fun (spring onward)

- [x] Movies: Letterboxd RSS + diary.csv import, Films widget (built early, Dec 2026)
- [ ] Books: Hardcover API + Goodreads CSV import (deferred; see INTEGRATIONS.md → Books)
- [ ] TV (Trakt), games (Steam)
- [ ] Travel map (reuse the nyc_travel MapLibre setup), places visited, countries/states
- [ ] People: last-seen tracker, birthdays, "reach out" nudges
- [ ] Photo of the day (Google Photos / manual), weather context (Open-Meteo)
- [ ] PWA install + home-screen widget (Scriptable) + Apple Watch complication via Shortcuts
- [ ] Shareable public cards (running year, music year)

### Phase 5: 2027 Wrapped (Nov–Dec 2027)

- [ ] Auto-generated year in review: miles, top songs, books, places, wins, money saved, best sleep month, longest streak, sharable 9:16 cards (reuse the nyc_travel "reel" idea)

## 6. Tech decisions

| Area | Choice | Why / alternatives |
|---|---|---|
| Framework | Next.js App Router, TypeScript | Same as wedding/nyc. Read `node_modules/next/dist/docs` for the installed version (see wedding's AGENTS.md). |
| Styling | Tailwind v4 + CSS variables for theme tokens; dark mode default | Matches wedding |
| Charts | **Recharts** for line/bar/area; **hand-written SVG** for calendar heatmaps, rings, sparklines; **MapLibre GL** for routes | Light, no heavy chart framework. Follow the `dataviz` skill when building. |
| DB | Supabase Postgres + pg_cron + pg_net + Storage | Already familiar, free tier |
| Auth | Supabase Auth (single user) | Same as wedding admin |
| LLM | Anthropic TypeScript SDK (`@anthropic-ai/sdk`), model `claude-opus-5-5`, structured outputs (`output_config.format`) for meal/pay stub JSON; server-side `fallbacks: "default"` for refusals | Opus is the default. Meal parsing could move to Haiku later if cost matters (your call). |
| MCP | `mcp-handler` + `@modelcontextprotocol/sdk` at `/api/mcp`, Streamable HTTP | Vercel-native. Claude connects from Anthropic's cloud, so it must be public HTTPS (it is). |
| Email in | Cloudflare Email Routing → Worker → `/api/email/inbound`, or Postmark/Resend inbound | You already use Cloudflare (R2 for the wedding) |
| Email out | Resend (free tier) | Weekly review |
| Nutrition DB | USDA FoodData Central (free API key) + Open Food Facts (barcodes) | Grounds Claude's estimates in real nutrient data |
| Weather | Open-Meteo | Free, no key |

## 7. API terms and constraints to design around (as of Dec 2026)

- **Strava:** the 2026 API policy (effective Jun 1, 2026) bars using API data in AI applications except via Strava's own MCP for subscribers; new Standard-tier developers need a Strava subscription. Data may only be shown to the athlete themselves. → `ai_allowed=false`. Strava data only appears on the private dashboard (a public running card must use Garmin data or manual totals). Webhooks + 1 athlete is all we need.
- **Oura:** personal access tokens are gone (Dec 2025); OAuth only, 10 users without approval, and Gen3+ needs an active membership. A partner agreement effective Jun 2026 restricts AI processing. → `ai_allowed=false` until verified otherwise.
- **Spotify:** Development Mode became the **Personal** tier (Dec 2026). It requires the owner to have **Premium**, allows 5 users and a reduced endpoint set. `recently-played` returns the last 50 only, so poll often, and use Last.fm as the system of record.
- **Garmin:** a **Personal API** tier (Oct 2026) gives you your own activity (JSON + FIT) and health data, pull-only, no approval step. The business program's status has been flip-flopping, so verify in the portal when you get the watch.
- **Vercel Hobby:** daily-only crons, so frequent jobs go through pg_cron. Hobby also blocks deploys from unrecognized git authors (see CLAUDE.md).

## 8. Open decisions (need your input)

1. **Domain/subdomain:** `life.<domain>`? Or `2027.<domain>`? (Recommended: `life.`, with `/2027` as a route, so 2028 just works. `2027.` could be added as an alias.)
2. **Wearable:** Garmin (best for running: VO2 max, training load, running dynamics, now has a personal API) vs Oura (best for sleep/recovery, needs a membership for the API). Both is fine; the adapters handle it.
3. **Strava subscription:** needed for API access as a new developer (and for its own MCP). Do you already subscribe?
4. **Strength app:** Hevy (has an API, needs Pro) vs keep logging in Strava (no sets/reps)?
5. **Budgeting:** build the Rocket Money features ourselves on SimpleFIN (recommended), or keep Rocket Money / Monarch and import its CSV export monthly?
6. **Supabase:** a new dedicated project (recommended) or the wedding project?
7. **Work data:** OK to pull work calendar/GitLab activity counts? (Only counts and titles, nothing sent to Claude, subject to your employer's policy.) Or keep work fully manual?
8. **Shared widgets:** anything you want public (e.g. running stats on a share card)?

## Setup checklist

Run this when Phase 0 starts. Each item has a matching env var in `.env.example`.

1. **Supabase:** new project → SQL editor → `supabase/migrations/001_life_core.sql` → Auth: create your user, disable sign-ups → Storage: private bucket `life-private` → Database → Extensions: enable `pg_cron`, `pg_net`.
2. **Vercel:** import the repo → env vars → Domains: `life.<domain>`.
3. **Anthropic:** API key in Vercel env (`ANTHROPIC_API_KEY`); for local dev, `ant auth login` or set the key.
4. **Strava:** create an API app at strava.com/settings/api → callback domain `life.<domain>` → Connect from Settings → create the webhook subscription (the script does it).
5. **Spotify:** developer dashboard → new app (Personal tier) → redirect URI → connect. **Last.fm:** create an API account, then in last.fm settings → Applications → connect Spotify scrobbling.
6. **Spotify privacy export:** spotify.com/account/privacy → request **Extended streaming history**.
7. **SimpleFIN Bridge:** sign up ($15/yr), link banks, create a Setup Token → paste it into Settings.
8. **USDA FoodData Central:** free API key at fdc.nal.usda.gov.
9. **Claude app:** Settings → Connectors → Add custom connector → `https://life.<domain>/api/mcp`.
10. **iPhone:** install the Shortcuts from Settings → Quick capture; optionally Health Auto Export (Premium) → REST API automation → `https://life.<domain>/api/webhooks/apple-health`.
