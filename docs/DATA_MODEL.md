# Data model

Postgres on Supabase. Every table is prefixed `life_`, so the schema can share a project if needed. The draft DDL is in [`supabase/migrations/001_life_core.sql`](../supabase/migrations/001_life_core.sql).

## Design rules

1. **Hybrid normalized + generic.** Things with their own shape (activities, meals, transactions, paychecks, listens) get their own tables. Simple daily numbers from any device go in a long/narrow **`life_metrics_daily`** `(date, source, metric) → value`. That's how a Garmin, an Oura, or both feed the same widgets without a schema change.
2. **Keep the raw payload.** Synced rows carry `raw jsonb` (or a `life_raw_payloads` row) so we can re-derive fields later.
3. **Idempotent upserts.** Every synced row has `(source, source_id)` unique, so webhooks and re-syncs never duplicate.
4. **`timestamptz` everywhere, plus a local `date`** for daily bucketing (a run at 11pm ET belongs to that day, not the next UTC day). `life_meta.timezone` defaults to `America/New_York`.
5. **Money as `numeric(12,2)`**, never float. Signed amounts on transactions (negative = outflow).
6. **`bigint generated always as identity`** primary keys (sequential and compact), except where an external ID is the natural key.
7. **RLS on, no policies, grants revoked** from `anon` and `authenticated`. Only the server (secret key) reads and writes, as in nyc_travel.
8. **Index every foreign key** and every `(date)` / `(occurred_at)` column a widget filters on.
9. **`life_sources.ai_allowed`** gates which rows may go to Claude (PLAN §7).

## Tables

| Group | Table | Grain | Fed by |
|---|---|---|---|
| **System** | `life_meta` | key → jsonb (timezone, targets, units) | Settings |
| | `life_sources` | one per integration: status, `ai_allowed`, encrypted tokens, cursor | Connect flows |
| | `life_sync_runs` | one per sync job run | Every sync |
| | `life_api_keys` | ingest keys (sha256 hash, scopes, last_used) | Settings |
| | `life_raw_payloads` | webhook/sync payload archive (pruned after 90 days unless pinned) | Webhooks |
| **Body** | `life_metrics_daily` | (date, source, metric) → value, unit | Wearables, Apple Health, scale, manual |
| | `life_sleep_sessions` | one per night: start/end, stages (jsonb), score | Wearables |
| | `life_biomarkers` | (date, marker) → value, unit, ref range, lab | PDF extraction |
| **Training** | `life_activities` | one per workout: type, start, duration, distance, elevation, HR, pace, polyline, gear, weather | Strava, Garmin, Hevy, manual |
| | `life_strength_sets` | one per set: exercise, reps, weight, rpe | Hevy, manual |
| | `life_gear` | shoes etc. with retire distance | Strava gear |
| | `life_races` | race calendar + results, linked activity | Manual |
| **Food** | `life_meals` | one per meal: time, type, description, photo, totals, confidence, capture channel | Quick capture |
| | `life_meal_items` | one per item: name, qty, unit, macros, fdc_id | Meal parser |
| | `life_saved_meals` | "usual" meals for one-tap re-log | Derived from edits |
| **Log** | `life_entries` | generic typed events: kind, value, text, tags, occurred_at | Check-ins, water, caffeine, alcohol, symptoms, notes, gratitude… |
| | `life_habits`, `life_habit_checks` | habit definitions + one row per (habit, date) | Shortcuts, NFC, MCP |
| | `life_journal` | longer-form entries | MCP/web |
| **Goals** | `life_goals` | tree: year goal → quarterly KR → weekly target; optional metric binding for auto-progress | Settings/MCP |
| | `life_goal_updates` | progress/confidence snapshots + notes | MCP/web, auto |
| | `life_accomplishments` | wins: date, area, title, impact, link | Quick capture |
| **Work** | `life_work_log` | one per day: hours, highlights, blockers, focus | Quick capture |
| **Money** | `life_accounts` | bank/card/brokerage/manual assets | SimpleFIN, manual |
| | `life_balances` | (account, date) → balance | SimpleFIN daily |
| | `life_transactions` | one per txn: posted date, amount, merchant (raw + clean), category, recurring link, tags, "worth it" | SimpleFIN, CSV, cash capture |
| | `life_categories`, `life_category_rules` | category tree + merchant regex → category | Settings |
| | `life_recurring` | detected subscriptions/bills: merchant, cadence, expected amount, next date, status | Nightly detection |
| | `life_budgets` | (month, category) → limit | Settings |
| | `life_paychecks` | one per stub: dates, gross, net, taxes jsonb, deductions jsonb, YTD jsonb, file path, linked txn | Stub extraction |
| **Media** | `life_listens` | one per play: played_at, track, artist, album, ms, source | Last.fm, Spotify, history import |
| | `life_media` | books/movies/shows/games/podcasts: status, dates, rating (1–10), rewatch, liked, year, url, image_url, external_ids; unique `(source_id, source_ref)` | Letterboxd, manual; later Hardcover/Trakt |
| **Life** | `life_people`, `life_interactions` | people + who/when/what | Quick capture, calendar |
| | `life_places` | visits/trips: name, lat/lng, arrived, left, trip | Overland/Swarm/manual |
| | `life_reviews` | weekly/monthly/quarterly reviews (stats snapshot + reflections + AI summary) | Cron + you |

## Canonical metric names (`life_metrics_daily.metric`)

`steps`, `active_kcal`, `total_kcal`, `sleep_min`, `sleep_score`, `deep_min`, `rem_min`, `light_min`, `awake_min`, `bedtime_local` (minutes after 6pm), `waketime_local`, `hrv_ms`, `rhr_bpm`, `readiness`, `body_battery_max`, `stress_avg`, `vo2max`, `weight_kg`, `body_fat_pct`, `muscle_kg`, `spo2_pct`, `resp_rate`, `temp_dev_c`, `mindful_min`, `daylight_min`, `training_load_acute`, `training_load_chronic`.

Units are stored canonically (kg, m, s, °C) and converted for display (lb, mi, min/mi, °F), following `life_meta.units`.

## Derived and rollup views (later)

- `life_v_daily`: one row per date with the key metrics pivoted, plus mood, kcal, protein, miles, spend. It powers year-in-pixels, the correlation explorer and the monthly scorecard. Use a materialized view refreshed nightly if it gets slow.
- `life_v_weekly_mileage`, `life_v_cashflow_monthly`, `life_v_habit_streaks`.

## Retention and size

The free tier gives 500 MB. Estimates for one year: activities with polylines ~2 MB, listens ~25k rows ~5 MB, transactions ~3k rows <1 MB, metrics ~15k rows ~2 MB. **Don't store per-second activity streams** in Postgres. Keep summary + polyline, and if streams are needed (HR zones), store a downsampled jsonb (e.g. 1 point / 15 s), or FIT files in Storage. Raw payloads get pruned at 90 days.
