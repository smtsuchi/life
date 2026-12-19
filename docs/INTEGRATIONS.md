# Integrations

Every data source worth considering, with the state of its API **as of December 2026**. Items marked ✅ were checked against 2026 sources while writing this (links at the bottom). Items marked ⚠️ rest on older knowledge or conflicting reports, so verify them before building.

**Priority:** P0 = before Jan 1 · P1 = January · P2 = when the device arrives / Q1 · P3 = nice to have

**AI allowed:** may this source's data be sent to Claude (weekly review, insights, "ask my data")? `no` means it can be shown on the dashboard but not fed to a model.

---

## 1. Running and fitness

| Source | Priority | What you get | Access / auth | Cost | Sync | AI allowed | Notes |
|---|---|---|---|---|---|---|---|
| **Strava** ✅ | P0 | Every activity: distance, pace, HR, elevation, splits, laps, polyline map, gear (shoe mileage), kudos, PRs/best efforts, segment efforts | OAuth2; a new app starts at 1 athlete (that's you) | API needs a Strava subscription for new Standard-tier developers (since Jun 2026) | **Webhook** on create/update/delete + full backfill script | **no** (2026 API policy restricts AI use) | Weight training *is* an activity type (`WeightTraining`, `Workout`, `Crossfit`), but there are **no sets/reps**, only duration and HR. Strava's own MCP exists for subscribers if you want Claude to talk to Strava directly. |
| **Garmin Connect** ✅ | P2 | Activities (JSON + FIT), daily health: steps, sleep stages, HRV status, Body Battery, stress, RHR, VO2 max, training status/load, respiration, SpO2 | **Personal API** (Oct 2026): personal API key under Garmin Connect → Settings → Personal API Key. Pull-only, own data, no approval | Free | Scheduled pull (15–30 min) | ⚠️ check the terms | **Recommended watch for a runner.** Best running metrics. If the personal tier changes, fall back to Garmin → Strava (activities) + Garmin → Apple Health → Health Auto Export (health). |
| **Oura** ✅ | P2 | Sleep (stages, score, latency), readiness, HRV, temp deviation, activity, SpO2, stress/resilience, cardiovascular age, tags | OAuth2 only (PATs removed Dec 2025); 10 users without approval | Gen3+ needs an **active Oura membership** (~$6/mo) | Webhooks + daily pull | **no** (partner agreement restricts AI processing, Jun 2026) | Best sleep tracker. Pairs well with a Garmin (watch for runs, ring for sleep). |
| **Whoop** ⚠️ | P3 | Recovery, strain, sleep, HRV, workouts | OAuth2 developer platform | Membership | Webhooks | ⚠️ | Alternative to Oura |
| **Apple Health** (via **Health Auto Export**) ✅ | P2 | *Everything* in HealthKit: steps, workouts, HR, HRV, sleep, weight, body fat, mindful minutes, nutrition, cycle data, plus whatever Garmin/Oura/scale write into Health | No web API. The iOS app **Health Auto Export** (Premium) POSTs JSON to our webhook on a schedule. Alternatives: Health Webhook, HealthPost, or a Shortcut | ~$25 lifetime / sub ⚠️ | **Webhook** (push from phone) | yes | **The universal fallback.** Also do one bulk import of Health → Export All Data (`export.zip`) for history. |
| **Hevy** ✅ | P2 | Strength workouts with exercises, sets, reps, weight, RPE; routines; body measurements; change feed (`since`) | API key from hevy.com/settings?developer | **Hevy Pro** required | Pull via the change feed | yes | Best option for weights tracking. **Strong** (CSV export only) is the alternative; Hevy also syncs to Strava/Apple Health. |
| **Withings** ⚠️ | P2 | Weight, body fat %, muscle mass, BP, sleep mat | OAuth2 public API | Free API; scale ~$100+ | Webhook notifications | yes | If you buy a smart scale. Any scale that writes to Apple Health works too. |
| **Runna / TrainingPeaks / Final Surge** ⚠️ | P3 | Planned workouts, training plan | Mostly no public API; calendar (ICS) feeds | — | ICS pull | — | Show the planned vs completed overlay via ICS |
| **Race results** (Athlinks, UltraSignup, RunSignup) | P3 | Official race times | Mostly manual or scraping | — | Manual entry | yes | Log races manually; link the Strava activity |
| **Peloton / Zwift** ⚠️ | P3 | Rides, classes | Unofficial APIs | — | — | — | Both sync to Strava anyway |

## 2. Body, health and medical

| Source | Priority | What | Access | Notes |
|---|---|---|---|---|
| **Blood work** (Function Health, Quest, Labcorp, Superpower) | P2 | Lipids, A1C, vitamin D, ferritin (important for runners), testosterone, CRP… | No APIs → **upload the PDF → Claude extracts biomarkers** → `life_biomarkers` | Chart each marker over time with reference ranges |
| **Dexcom / Stelo / Libre (CGM)** ⚠️ | P3 | Continuous glucose | Dexcom has a developer API (OAuth); Libre via LibreView exports | Fascinating paired with meal logs; optional 2-week experiment |
| **Blood pressure cuff** | P3 | BP | Withings / Omron → Apple Health | |
| **Doctor visits / meds / vaccines** | P2 | Appointments, prescriptions | Manual + Apple Health Records (FHIR) via Health Auto Export | |
| **Eight Sleep** ⚠️ | P3 | Bed temp, sleep | Unofficial API | |
| **Natural Cycles / cycle data** | — | — | Apple Health | If relevant |
| **Sunlight / UV, air quality** | P3 | Context | Open-Meteo air quality API (free) | |

## 3. Food and nutrition

| Source | Priority | What | Access | Notes |
|---|---|---|---|---|
| **Our own meal logger** (MCP + Shortcut + web) | **P0** | Meals in plain English or from a photo → items + macros | Claude (structured output) + USDA FDC + Open Food Facts | See QUICK_CAPTURE.md. Replaces MyFitnessPal. |
| **USDA FoodData Central** | P0 | Nutrient database (generic + branded foods) | Free API key | Grounding for estimates |
| **Open Food Facts** | P1 | Barcode → product nutrition | Free, no key | Barcode-scan Shortcut |
| **Restaurant menus / chains** | P1 | Calories for Chipotle, Sweetgreen, etc. | Claude knows most chains; FDC branded | |
| **MyFitnessPal** | — | — | Public API closed | Don't use |
| **Cronometer / MacroFactor** | P3 | If you prefer a dedicated app | No public API; CSV export / Apple Health nutrition | Health Auto Export picks up the nutrition they write to Health |
| **Grocery receipts** (Instacart, Amazon Fresh, Whole Foods) | P3 | What you buy | Email forwarding → Claude parse | Grocery spend + healthy-ratio |
| **Water** | P1 | Intake | Shortcut / NFC tag on the water bottle / HidrateSpark → Health | |
| **Caffeine / alcohol** | P1 | Intake | Quick capture | Correlate with sleep and HRV |

## 4. Mind, mood and productivity

| Source | Priority | What | Access | Notes |
|---|---|---|---|---|
| **Daily check-in** (ours) | P1 | Mood, energy, stress, 1-line note | Shortcut at 9pm / MCP / web | The single highest-value manual habit |
| **Journal** (ours, or Day One) | P2 | Entries | Ours via MCP/web; Day One has no API, but JSON export works | Claude can summarize ours |
| **How We Feel / Bearable / Daylio** | P3 | Mood | Exports / Apple Health "State of Mind" (iOS 17+) via Health Auto Export | State of Mind in Health is a nice native option |
| **Headspace / Calm / Apple Mindfulness** | P2 | Meditation minutes | Apple Health mindful minutes | |
| **Screen Time** | P3 | Phone usage | No API. Shortcuts automation can grab limited data; or log a weekly screenshot and have Claude read it | ⚠️ awkward |
| **RescueTime / Rize / Timing (Mac)** | P3 | Computer time by category | RescueTime API key; Timing has a web API | Deep work hours |
| **Todoist / Things / TickTick** | P2 | Tasks completed | Todoist REST API (token); Things via URL scheme/DB | Tasks-completed chart |
| **Notion** | P3 | If you keep goals/notes there | Notion API (integration token) | |
| **Google Calendar** | P1 | Events → meetings hours, social time, travel | Google OAuth (Calendar read-only) | Also feeds the "people" tracker |
| **WakaTime** | P3 | Coding time by language | API key | Side projects |
| **GitHub** | P2 | Commits, PRs, contribution graph (personal: `smtsuchi`) | Personal access token / GraphQL | Side-project activity |

## 5. Work

| Source | Priority | What | Access | Notes |
|---|---|---|---|---|
| **Work log** (ours) | P1 | Daily: hours, focus, highlights, blockers | Quick capture / MCP ("log work: shipped X, reviewed 3 MRs") | Feeds the brag doc |
| **Accomplishments / brag doc** (ours) | P1 | Wins with impact, links | Quick capture | Export for the performance review |
| **GitLab (work)** ⚠️ | P3 | MRs opened/merged/reviewed counts | GitLab API PAT (read_api) | **Check employer policy first.** Store counts and titles only, `ai_allowed=false` by default. |
| **Work calendar** | P3 | Meeting hours vs focus time | Google/Outlook calendar read | Same caveat |
| **Jira** ⚠️ | P3 | Tickets closed | Jira API | Same caveat |
| **Slack** | — | — | — | Don't; too noisy and sensitive |
| **Career** | P2 | Salary history, raises, promotions, certifications, courses | Manual | Lives on the Work + Money pages |

## 6. Money (the Rocket Money part)

Rocket Money, Monarch and Copilot **have no public APIs**. We build the same features on a bank-data aggregator.

| Source | Priority | What | Access | Cost | Notes |
|---|---|---|---|---|---|
| **SimpleFIN Bridge** ✅ | **P1** | Accounts, balances, transactions (~16k US institutions via MX), daily refresh | You create a Setup Token, exchange it for an access URL, then read via HTTP basic auth | **$15/yr** (or $1.50/mo) | **Recommended.** Read-only, made for personal/self-hosted tools (Actual Budget, Firefly III use it). ~90 days of history on first connect. |
| **Plaid** ✅ | — | Same, plus richer categorization, investments, liabilities | Business-oriented; unpublished pricing; free tier limited to 200 calls/product | $$ / sales | Overkill for one person; only if SimpleFIN can't reach a bank |
| **Teller** ⚠️ | P3 | Accounts + transactions | Free dev tier for small usage | ~free | Backup aggregator |
| **SnapTrade** ⚠️ | P2 | Brokerage holdings, positions, trades (Robinhood, Schwab, Fidelity, Vanguard…) | API key; personal tier | free/low | For an investments widget with real holdings |
| **Coinbase / Kraken** ⚠️ | P3 | Crypto balances | Read-only API keys | free | |
| **Bank/credit card CSV** | P1 | Backfill, or banks SimpleFIN misses | Upload → mapping → import | — | Always-available fallback |
| **Rocket Money / Monarch CSV export** | P1 | History you already have there | CSV import | — | Backfill 2026 so "vs last year" works |
| **Pay stubs** (ADP, Gusto, Workday, Paychex) | **P1** | Gross, net, federal/state/FICA withholding, 401k, HSA, benefits, YTD | No personal APIs → **PDF upload or email forward → Claude extracts** | — | Matched to the deposit transaction automatically |
| **401k provider** (Fidelity, Vanguard, Empower) | P2 | Balance, contributions | SimpleFIN/SnapTrade if supported; else monthly manual | — | |
| **Credit score** (Credit Karma, card issuers) | P3 | Score trend | No API → monthly manual entry or screenshot → Claude | — | |
| **Venmo / Zelle / cash** | P1 | P2P and cash spend | Venmo shows up via the bank; cash via the "log expense" quick capture | — | |
| **Amazon orders** | P3 | Itemized purchases (to split "AMAZON" charges) | Order history export / email forward | — | Fixes the biggest categorization blind spot |
| **Taxes** | P3 | Refund/owed, effective rate | Manual / TurboTax PDF → Claude | — | Paycheck YTD → projected tax bill widget |
| **Rent / mortgage, utilities** | P1 | Recurring | Detected from transactions | — | |
| **Real assets** (car via KBB, home via Zillow) | P3 | Net worth inputs | Manual quarterly | — | |

**Features we build on top:** auto-categorization (rules + Claude for unknown merchants), recurring/subscription detection (same merchant, similar amount, regular interval), "subscription price went up" alerts, upcoming bills calendar, budgets with pace ("you've spent 62% of Dining with 48% of the month gone"), cash flow, savings rate, net worth over time, sinking funds (wedding/honeymoon, travel, emergency fund), no-spend day streaks, paycheck breakdown. Cancel *suggestions* only; we can't cancel for you.

## 7. Music, media and entertainment

### Music: should you switch from Spotify? **No. Keep Spotify, add Last.fm.**

| Source | Priority | What | Access | Notes |
|---|---|---|---|---|
| **Last.fm** ✅ | **P0** | **Every play, forever**, with timestamps (`user.getRecentTracks`), top artists/albums/tracks by period, loved tracks | Free API key; connect Spotify in last.fm → Settings → Applications | **System of record for listening.** Spotify scrobbling is officially supported; reconnect if the link expires (a known 2026 annoyance). |
| **Spotify Web API** ✅ | P0 | Now playing, recently played (**last 50 only**), top artists/tracks (4 wks / 6 mo / ~1 yr), playlists, saved tracks, artwork | OAuth; the **Personal tier** (formerly Dev Mode) requires the app owner to have **Premium**; 5 users; reduced endpoints (audio features/recommendations are gone) | Use for "now playing" + artwork; poll recently-played as a backup to Last.fm. **Never sent to Claude** (Developer Terms forbid feeding Spotify content to AI; `ai_allowed = false`, migration 005). Follows Spotify's agent guide: Personal-spec endpoints only, minimal scopes, QUOTA_EXCEEDED pauses syncs, Spotify logo on the widget |
| **Spotify Extended Streaming History** ✅ | P0 (request now) | Your **entire lifetime** of streams (ms played, skips, platform, shuffle) as JSON | spotify.com/account/privacy → request; arrives within ~30 days | One-time backfill + re-request in Dec 2027 to fill gaps for Wrapped |
| **stats.fm** ⚠️ | P3 | Nice stats UI | Unofficial | Not needed |
| **Apple Music** | — | Recently played without reliable timestamps; no full history API | MusicKit | Worse than Spotify + Last.fm; don't switch |
| **YouTube Music / Tidal / Amazon** | — | Limited or no history APIs | — | Tidal/YT Music can scrobble to Last.fm via third-party apps |
| **Podcasts** (Pocket Casts, Overcast, Apple) | P3 | Episodes listened | Overcast OPML export; Pocket Casts unofficial API | |
| **Audible** | P3 | Listening time | No API; manual / Goodreads | |

### Media

| Source | Priority | What | Access |
|---|---|---|---|
| **Hardcover** ⚠️ | P3 (deferred) | Books: reading, read, ratings, pages | GraphQL API (token): the modern Goodreads replacement. See *Books* below |
| **Goodreads** | P3 (deferred) | Book history | API closed since Dec 2020 → CSV export / shelf RSS. See *Books* below |
| **StoryGraph** | P3 | Books | No API → CSV export |
| **Kindle** | P3 | Highlights, reading time | Highlights via email/Readwise |
| **Readwise** ⚠️ | P3 | Highlights from everything | API token |
| **Trakt** ⚠️ | P3 | Movies + TV watched (auto-scrobbles from Plex/Infuse/etc.) | OAuth API |
| **Letterboxd** ✅ | **Built** | Film diary: watch date, rating, like, rewatch, review, poster, TMDB id | API closed to personal projects → **public RSS feed** + **diary.csv import**. See below |
| **Netflix** | P3 | Viewing history | CSV download from account settings |
| **Steam** ⚠️ | P3 | Games, playtime | Web API key |
| **YouTube** | P3 | Watch history | Google Takeout only |

### Letterboxd (built)

Letterboxd's API is request-only and, per [letterboxd.com/api-beta](https://letterboxd.com/api-beta/), not granted for personal, data-visualization or LLM projects. So the adapter (`lib/sources/letterboxd.ts`) uses what every member already publishes:

- **RSS** `letterboxd.com/<username>/rss/`: latest ~50 activity items. Diary items carry `letterboxd:watchedDate`, `filmTitle`, `filmYear`, `memberRating` (0.5–5), `memberLike`, `rewatch`, `tmdb:movieId`, a poster and the review. List items are skipped. Polled every 6 h by pg_cron (`004_letterboxd.sql`) and on **Sync now**.
- **diary.csv**: Letterboxd → Settings → Data → Export, then upload `diary.csv` (or `reviews.csv`) in dashboard **Settings → Letterboxd**. One-time backfill of the full history.
- Each watch (rewatches included) is one `life_media` row (`kind = 'movie'`, rating ×2 to the 1–10 scale). `source_ref = watched_date|title|year`, so RSS and CSV rows for the same watch dedupe. A CSV import never overwrites existing rows (RSS has the poster, like and TMDB id); RSS updates rows on later syncs.
- Your profile must be public for the feed to work. `ai_allowed = true`: it's your own published diary, read from the public feed, not the API.
- Later: posters/runtime/genres from TMDB (free key) using `external_ids.tmdb_movie`, for "hours watched" and genre breakdowns.

### Books: Goodreads / Hardcover (noted, not building yet)

- **Goodreads** has issued no developer keys since Dec 2020 and has deactivated idle ones. What remains: the **CSV export** (My Books → Import/Export) and per-shelf **RSS** (`goodreads.com/review/list_rss/<user-id>?shelf=read`; still worked at last report, unverified in 2026).
- **Hardcover** is the recommended path when this gets built: it imports the Goodreads CSV, then a GraphQL API (personal token, `HARDCOVER_API_TOKEN`) gives reading status, dates, ratings and pages for a real sync.
- **Plan when it's picked up:** a `lib/sources/hardcover.ts` adapter writing `life_media` (`kind = 'book'`, `pages`, `started_on`/`finished_on`), same `(source_id, source_ref)` upsert as Letterboxd, plus a Goodreads `goodreads_library_export.csv` importer as a fallback for anyone staying on Goodreads. Open Library (no key) for covers/metadata.
- Until then, books can be logged by hand: the `log_media` MCP tool, `/api/ingest/media`, or "finished Project Hail Mary, 5 stars" in Log anything.

## 8. Places, travel and context

| Source | Priority | What | Access | Notes |
|---|---|---|---|---|
| **Overland / OwnTracks** (iOS) | P3 | Continuous location → POST to our endpoint | Self-hosted webhook | Google Timeline moved on-device in 2024, so this is the replacement. Heavy data: store sampled points only. |
| **Swarm / Foursquare** ⚠️ | P3 | Check-ins | OAuth API | Places-visited map |
| **Apple Photos / Google Photos** | P3 | Photo locations + photo-of-the-day | Google Photos API is restricted to app-created content since 2025 ⚠️ → upload via Shortcut | |
| **Flighty / TripIt** | P3 | Flights, miles flown | TripIt API ⚠️; Flighty export | Flight map + total miles |
| **nyc_travel** (yours) | P3 | Trips you've planned | Same Supabase (if shared) | Link trips into the travel page |
| **Open-Meteo** | P2 | Weather per day (temp, rain), for the run conditions context | Free | "Coldest run of the year" |
| **Sunrise/sunset** | P3 | Daylight hours | Computed | Mood vs daylight |

## 9. People and relationships

| Source | Priority | What | Access |
|---|---|---|---|
| **People log** (ours) | P3 | Who you saw, when, what you did | Quick capture ("saw Mike for dinner") |
| **Google Contacts / iCloud** | P3 | Birthdays | Google People API |
| **Calendar** | P3 | Social events (auto-detect "dinner with …") | Google Calendar |
| **Messages** | — | Don't | — |

## 10. Plumbing (not data sources, but needed)

| Service | Use | Cost |
|---|---|---|
| Supabase | DB, Auth, Storage, pg_cron | Free |
| Vercel | Hosting, daily cron | Hobby, free |
| Anthropic API | Meal parsing, pay stub/biomarker extraction, categorization, weekly review | ~$1–5/mo estimated |
| Resend | Weekly review email | Free tier |
| Cloudflare Email Routing | `log@<domain>` inbound email → Worker → our API | Free |
| `mcp-handler` | MCP server on Vercel | Free |
| Scriptable (iOS) | Home-screen widget reading `/api/widget` | Free |
| Sentry (optional) | Error tracking on syncs | Free tier |

---

## Sources (checked Dec 2026)

- Spotify: [Update on Developer Access and Platform Security (Feb 2026)](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security) · [Feb 2026 migration guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide) · [Web API changelog Dec 2026 (Personal tier)](https://developer.spotify.com/documentation/web-api/references/changes/december-2026) · [TechCrunch coverage](https://techcrunch.com/2026/02/06/spotify-changes-developer-mode-api-to-require-premium-accounts-limits-test-users/)
- Oura: [Oura API authentication docs](https://api.ouraring.com/docs/authentication) · [The Oura API (support)](https://support.ouraring.com/hc/en-us/articles/4415266939155-The-Oura-API) · [Terra: Oura API AI restrictions](https://tryterra.co/blog/oura-api-ai-apps-access-permissions-commercial-restrictions)
- Garmin: [Garmin Connect Developer Program overview](https://developer.garmin.com/gc-developer-program/overview) · [the5krunner: Garmin personal API (Oct 2026)](https://the5krunner.com/2026/10/22/garmin-personal-api/) · [Garmin API access paused (Sep 2026)](https://the5krunner.com/2026/09/14/garmin-developer-api-access-paused/)
- Strava: [Strava API policy](https://www.strava.com/legal/api_policy) · [Strava API agreement](https://www.strava.com/api-agreement) · [TechRepublic: Strava tightens API access](https://www.techrepublic.com/article/news-strava-api-scraping-crackdown/) · [Terra: Strava API changes 2026](https://tryterra.co/blog/strava-api-changes-2026)
- Money: [SimpleFIN Bridge](https://beta-bridge.simplefin.org/) · [SimpleFIN integration notes](https://www.mintlify.com/we-promise/sure/integrations/simplefin) · [Plaid pricing](https://plaid.com/en-eu/pricing/)
- Hevy: [Hevy API directory listing](https://apis.io/providers/hevy/) · [Serval Hevy integration docs](https://docs.serval.com/sections/integrations/hevy)
- Last.fm: [Last.fm API](https://www.last.fm/api)
- Apple Health: [Health Auto Export (App Store)](https://apps.apple.com/app/id1115567069) · [Health Auto Export wiki](https://github.com/Lybron/health-auto-export/wiki)
- MCP: [Vercel: Build an MCP server with Next.js](https://vercel.com/docs/mcp/build/nextjs) · [mcp-handler](https://github.com/vercel/mcp-handler) · [Claude: custom connectors with remote MCP](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
