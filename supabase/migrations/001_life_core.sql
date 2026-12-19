-- Life Dashboard 2027: core schema (DRAFT, review before running).
-- Run in the Supabase SQL editor or with `supabase db push`.
-- Every name is prefixed life_ so it can share a project, though a dedicated
-- project is recommended (docs/PLAN.md §4).
--
-- Access model: RLS on, no policies, and table grants revoked from anon and
-- authenticated. Only the server (secret key) can read or write; the browser
-- goes through /api. Same approach as nyc_travel.

-- ───────────────────────────── System ─────────────────────────────

create table if not exists life_meta (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists life_sources (
  id text primary key,                         -- 'strava', 'garmin', 'oura', 'spotify', 'lastfm', 'simplefin', …
  status text not null default 'disconnected'
    check (status in ('disconnected', 'connected', 'error', 'paused')),
  ai_allowed boolean not null default false,   -- may this source's data be sent to an LLM?
  tokens_enc text,                             -- AES-256-GCM ciphertext (lib/crypto.ts), never plaintext
  token_expires_at timestamptz,
  scopes text[],
  cursor jsonb,                                -- provider-specific sync cursor
  config jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists life_sync_runs (
  id bigint generated always as identity primary key,
  source_id text not null references life_sources(id) on delete cascade,
  kind text not null default 'pull' check (kind in ('pull', 'webhook', 'backfill', 'manual')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  rows_upserted integer not null default 0,
  error text
);
create index if not exists life_sync_runs_source_started on life_sync_runs (source_id, started_at desc);

create table if not exists life_api_keys (
  id bigint generated always as identity primary key,
  name text not null,                          -- 'iPhone Shortcuts', 'NFC', 'email worker'
  key_hash text not null unique,               -- sha256 hex of the key; the key itself is shown once
  key_prefix text not null,                    -- first 8 chars, for display
  scopes text[] not null default array['*'],
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists life_raw_payloads (
  id bigint generated always as identity primary key,
  source_id text not null references life_sources(id) on delete cascade,
  received_at timestamptz not null default now(),
  pinned boolean not null default false,       -- unpinned rows are pruned after 90 days
  payload jsonb not null
);
create index if not exists life_raw_payloads_source_received on life_raw_payloads (source_id, received_at);

-- ───────────────────────────── Body ─────────────────────────────

create table if not exists life_metrics_daily (
  date date not null,
  source_id text not null references life_sources(id) on delete cascade,
  metric text not null,                        -- canonical names in docs/DATA_MODEL.md
  value double precision not null,
  unit text not null,
  updated_at timestamptz not null default now(),
  primary key (date, source_id, metric)
);
create index if not exists life_metrics_daily_metric_date on life_metrics_daily (metric, date);
create index if not exists life_metrics_daily_source on life_metrics_daily (source_id);

create table if not exists life_sleep_sessions (
  id bigint generated always as identity primary key,
  source_id text not null references life_sources(id) on delete cascade,
  source_ref text not null,
  date date not null,                          -- the night's wake-up date
  start_at timestamptz not null,
  end_at timestamptz not null,
  score smallint,
  stages jsonb,                                -- {deep_min, rem_min, light_min, awake_min, hypnogram?}
  raw jsonb,
  unique (source_id, source_ref)
);
create index if not exists life_sleep_sessions_date on life_sleep_sessions (date);

create table if not exists life_biomarkers (
  id bigint generated always as identity primary key,
  date date not null,
  marker text not null,                        -- 'ferritin', 'vitamin_d_25oh', 'ldl', …
  value double precision not null,
  unit text not null,
  ref_low double precision,
  ref_high double precision,
  lab text,
  file_path text,                              -- source PDF in the private bucket
  created_at timestamptz not null default now()
);
create index if not exists life_biomarkers_marker_date on life_biomarkers (marker, date);

-- ───────────────────────────── Training ─────────────────────────────

create table if not exists life_gear (
  id bigint generated always as identity primary key,
  source_id text references life_sources(id) on delete set null,
  source_ref text,
  kind text not null default 'shoes',
  name text not null,
  retire_at_m double precision default 700000, -- ~435 mi
  retired boolean not null default false,
  unique (source_id, source_ref)
);
create index if not exists life_gear_source on life_gear (source_id);

create table if not exists life_activities (
  id bigint generated always as identity primary key,
  source_id text not null references life_sources(id) on delete cascade,
  source_ref text not null,                    -- provider activity id
  type text not null,                          -- run, trail_run, ride, walk, hike, strength, yoga, swim, other
  name text,
  start_at timestamptz not null,
  date date not null,                          -- local date
  duration_s integer not null,
  moving_s integer,
  distance_m double precision,
  elevation_gain_m double precision,
  avg_hr smallint,
  max_hr smallint,
  avg_cadence double precision,
  kcal integer,
  training_load double precision,
  perceived_effort smallint check (perceived_effort between 1 and 10),
  polyline text,                               -- encoded summary polyline
  gear_id bigint references life_gear(id) on delete set null,
  weather jsonb,
  best_efforts jsonb,                          -- [{name:'5k', elapsed_s, …}]
  notes text,
  raw jsonb,
  updated_at timestamptz not null default now(),
  unique (source_id, source_ref)
);
create index if not exists life_activities_date on life_activities (date);
create index if not exists life_activities_type_date on life_activities (type, date);
create index if not exists life_activities_gear on life_activities (gear_id);

create table if not exists life_strength_sets (
  id bigint generated always as identity primary key,
  activity_id bigint not null references life_activities(id) on delete cascade,
  exercise text not null,
  muscle_group text,
  set_index smallint not null,
  reps smallint,
  weight_kg double precision,
  rpe double precision,
  is_warmup boolean not null default false
);
create index if not exists life_strength_sets_activity on life_strength_sets (activity_id);
create index if not exists life_strength_sets_exercise on life_strength_sets (exercise);

create table if not exists life_races (
  id bigint generated always as identity primary key,
  name text not null,
  date date not null,
  distance_m double precision not null,
  location text,
  goal_time_s integer,
  result_time_s integer,
  place_overall integer,
  place_age_group integer,
  activity_id bigint references life_activities(id) on delete set null,
  status text not null default 'planned' check (status in ('planned', 'registered', 'done', 'dns', 'dnf')),
  notes text
);
create index if not exists life_races_date on life_races (date);
create index if not exists life_races_activity on life_races (activity_id);

-- ───────────────────────────── Food ─────────────────────────────

create table if not exists life_meals (
  id bigint generated always as identity primary key,
  eaten_at timestamptz not null,
  date date not null,
  meal_type text check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack', 'drink')),
  description text not null,                   -- what you said, verbatim
  photo_path text,
  kcal double precision,
  protein_g double precision,
  carbs_g double precision,
  fat_g double precision,
  fiber_g double precision,
  confidence double precision check (confidence between 0 and 1),
  channel text not null default 'web' check (channel in ('mcp', 'shortcut', 'web', 'email', 'api')),
  parse_model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists life_meals_date on life_meals (date);

create table if not exists life_meal_items (
  id bigint generated always as identity primary key,
  meal_id bigint not null references life_meals(id) on delete cascade,
  name text not null,
  qty double precision,
  unit text,
  kcal double precision,
  protein_g double precision,
  carbs_g double precision,
  fat_g double precision,
  fiber_g double precision,
  fdc_id integer,                              -- USDA FoodData Central id, when matched
  barcode text
);
create index if not exists life_meal_items_meal on life_meal_items (meal_id);

create table if not exists life_saved_meals (
  id bigint generated always as identity primary key,
  name text not null unique,                   -- 'usual oatmeal'
  items jsonb not null,
  uses integer not null default 0,
  last_used_at timestamptz
);

-- ───────────────────────────── Generic log ─────────────────────────────

create table if not exists life_entries (
  id bigint generated always as identity primary key,
  kind text not null,                          -- mood, energy, stress, water, caffeine, alcohol, weight, symptom,
                                               -- supplement, meditation, note, gratitude, sleep_quality, injury, …
  occurred_at timestamptz not null default now(),
  date date not null,
  value double precision,
  unit text,
  text text,
  tags text[] not null default '{}',
  private boolean not null default false,      -- excluded from AI and share cards
  channel text not null default 'web',
  created_at timestamptz not null default now()
);
create index if not exists life_entries_kind_date on life_entries (kind, date);
create index if not exists life_entries_date on life_entries (date);
create index if not exists life_entries_tags on life_entries using gin (tags);

create table if not exists life_habits (
  id bigint generated always as identity primary key,
  name text not null unique,
  emoji text,
  target_per_week smallint not null default 7 check (target_per_week between 1 and 7),
  area text,
  active boolean not null default true,
  sort_order real not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists life_habit_checks (
  habit_id bigint not null references life_habits(id) on delete cascade,
  date date not null,
  done boolean not null default true,
  note text,
  checked_at timestamptz not null default now(),
  primary key (habit_id, date)
);
create index if not exists life_habit_checks_date on life_habit_checks (date);

create table if not exists life_journal (
  id bigint generated always as identity primary key,
  date date not null,
  title text,
  body text not null,
  mood smallint check (mood between 1 and 10),
  private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists life_journal_date on life_journal (date);

-- ───────────────────────────── Goals and wins ─────────────────────────────

create table if not exists life_goals (
  id bigint generated always as identity primary key,
  parent_id bigint references life_goals(id) on delete cascade,
  level text not null check (level in ('year', 'quarter', 'month', 'week')),
  period_start date not null,
  period_end date not null,
  area text not null,                          -- health, fitness, career, money, relationships, fun, growth
  title text not null,
  description text,
  metric text,                                 -- optional auto-progress binding, e.g. 'run_distance_m'
  target double precision,
  unit text,
  direction text not null default 'up' check (direction in ('up', 'down', 'done')),
  status text not null default 'active' check (status in ('active', 'done', 'dropped', 'paused')),
  sort_order real not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists life_goals_parent on life_goals (parent_id);
create index if not exists life_goals_period on life_goals (period_start, period_end);

create table if not exists life_goal_updates (
  id bigint generated always as identity primary key,
  goal_id bigint not null references life_goals(id) on delete cascade,
  at timestamptz not null default now(),
  progress double precision,
  confidence smallint check (confidence between 0 and 100),
  note text
);
create index if not exists life_goal_updates_goal_at on life_goal_updates (goal_id, at);

create table if not exists life_accomplishments (
  id bigint generated always as identity primary key,
  date date not null,
  area text not null default 'life',
  title text not null,
  impact text,
  link text,
  photo_path text,
  is_first boolean not null default false,     -- "firsts of 2027"
  created_at timestamptz not null default now()
);
create index if not exists life_accomplishments_date on life_accomplishments (date);

-- ───────────────────────────── Work ─────────────────────────────

create table if not exists life_work_log (
  date date primary key,
  hours double precision,
  focus_rating smallint check (focus_rating between 1 and 10),
  highlights text,
  blockers text,
  pto boolean not null default false,
  updated_at timestamptz not null default now()
);

-- ───────────────────────────── Money ─────────────────────────────

create table if not exists life_accounts (
  id bigint generated always as identity primary key,
  source_id text references life_sources(id) on delete set null,
  source_ref text,
  institution text,
  name text not null,
  kind text not null check (kind in ('checking', 'savings', 'credit', 'brokerage', 'retirement', 'hsa', 'loan', 'crypto', 'asset', 'other')),
  currency text not null default 'USD',
  is_liability boolean not null default false,
  hidden boolean not null default false,
  unique (source_id, source_ref)
);
create index if not exists life_accounts_source on life_accounts (source_id);

create table if not exists life_balances (
  account_id bigint not null references life_accounts(id) on delete cascade,
  date date not null,
  balance numeric(14,2) not null,
  primary key (account_id, date)
);
create index if not exists life_balances_date on life_balances (date);

create table if not exists life_categories (
  id bigint generated always as identity primary key,
  parent_id bigint references life_categories(id) on delete set null,
  name text not null unique,
  kind text not null default 'expense' check (kind in ('expense', 'income', 'transfer', 'savings')),
  emoji text
);
create index if not exists life_categories_parent on life_categories (parent_id);

create table if not exists life_category_rules (
  id bigint generated always as identity primary key,
  pattern text not null,                       -- case-insensitive regex on the raw merchant/description
  category_id bigint not null references life_categories(id) on delete cascade,
  merchant_clean text,                         -- rename "SQ *BLUE BOTTLE 123" → "Blue Bottle"
  priority smallint not null default 100
);
create index if not exists life_category_rules_category on life_category_rules (category_id);

create table if not exists life_recurring (
  id bigint generated always as identity primary key,
  merchant text not null,
  category_id bigint references life_categories(id) on delete set null,
  cadence text not null check (cadence in ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
  expected_amount numeric(12,2) not null,
  next_date date,
  is_subscription boolean not null default true,
  status text not null default 'active' check (status in ('active', 'cancelled', 'ignored')),
  last_amount numeric(12,2),
  price_changed_at date,
  note text
);
create index if not exists life_recurring_category on life_recurring (category_id);
create index if not exists life_recurring_next on life_recurring (next_date) where status = 'active';

create table if not exists life_transactions (
  id bigint generated always as identity primary key,
  account_id bigint not null references life_accounts(id) on delete cascade,
  source_ref text,                             -- provider txn id (null for manual/cash)
  posted_on date not null,
  amount numeric(12,2) not null,               -- negative = money out
  description_raw text not null,
  merchant text,
  category_id bigint references life_categories(id) on delete set null,
  recurring_id bigint references life_recurring(id) on delete set null,
  pending boolean not null default false,
  tags text[] not null default '{}',
  worth_it boolean,                            -- 👍/👎 values-based spending
  note text,
  created_at timestamptz not null default now(),
  unique (account_id, source_ref)
);
create index if not exists life_transactions_posted on life_transactions (posted_on);
create index if not exists life_transactions_category_posted on life_transactions (category_id, posted_on);
create index if not exists life_transactions_recurring on life_transactions (recurring_id);

create table if not exists life_budgets (
  month date not null check (extract(day from month) = 1),
  category_id bigint not null references life_categories(id) on delete cascade,
  amount numeric(12,2) not null,
  primary key (month, category_id)
);
create index if not exists life_budgets_category on life_budgets (category_id);

create table if not exists life_paychecks (
  id bigint generated always as identity primary key,
  employer text not null,
  pay_date date not null,
  period_start date,
  period_end date,
  gross numeric(12,2) not null,
  net numeric(12,2) not null,
  taxes jsonb not null default '{}'::jsonb,       -- {federal, state, local, social_security, medicare}
  deductions jsonb not null default '{}'::jsonb,  -- {401k, roth_401k, hsa, medical, dental, …}
  employer_contrib jsonb not null default '{}'::jsonb,
  ytd jsonb,
  hours double precision,
  file_path text,
  transaction_id bigint references life_transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (employer, pay_date)
);
create index if not exists life_paychecks_txn on life_paychecks (transaction_id);

-- ───────────────────────────── Media ─────────────────────────────

create table if not exists life_listens (
  id bigint generated always as identity primary key,
  played_at timestamptz not null,
  track text not null,
  artist text not null,
  album text,
  ms_played integer,
  source_id text not null references life_sources(id) on delete cascade,  -- 'lastfm', 'spotify', 'spotify_history'
  spotify_uri text,
  unique (played_at, track, artist)            -- dedupes Last.fm vs Spotify vs history import
);
create index if not exists life_listens_artist on life_listens (artist);
create index if not exists life_listens_source on life_listens (source_id);

create table if not exists life_media (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('book', 'movie', 'show', 'game', 'podcast', 'album')),
  title text not null,
  creator text,
  status text not null default 'done' check (status in ('want', 'in_progress', 'done', 'dropped')),
  started_on date,
  finished_on date,
  rating smallint check (rating between 1 and 10),
  pages integer,
  source_id text references life_sources(id) on delete set null,
  source_ref text,
  notes text
);
create index if not exists life_media_kind_finished on life_media (kind, finished_on);
create index if not exists life_media_source on life_media (source_id);

-- ───────────────────────────── People and places ─────────────────────────────

create table if not exists life_people (
  id bigint generated always as identity primary key,
  name text not null unique,
  relation text,
  birthday date,
  reach_out_every_days integer,
  notes text
);

create table if not exists life_interactions (
  id bigint generated always as identity primary key,
  person_id bigint not null references life_people(id) on delete cascade,
  date date not null,
  what text
);
create index if not exists life_interactions_person_date on life_interactions (person_id, date);

create table if not exists life_places (
  id bigint generated always as identity primary key,
  name text not null,
  kind text,                                   -- city, restaurant, trailhead, country, …
  lat double precision,
  lng double precision,
  arrived_at timestamptz,
  left_at timestamptz,
  trip text,
  source_id text references life_sources(id) on delete set null,
  source_ref text,
  unique (source_id, source_ref)
);
create index if not exists life_places_arrived on life_places (arrived_at);

create table if not exists life_reviews (
  id bigint generated always as identity primary key,
  period text not null check (period in ('week', 'month', 'quarter', 'year')),
  period_start date not null,
  stats jsonb not null,                        -- snapshot of the numbers at review time
  reflection text,                             -- yours
  ai_summary text,                             -- Claude's, built only from ai_allowed sources
  created_at timestamptz not null default now(),
  unique (period, period_start)
);

-- ───────────────────────────── Lock it down ─────────────────────────────

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'life\_%' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Private storage bucket for meal photos, pay stubs, lab PDFs (signed URLs only).
insert into storage.buckets (id, name, public, file_size_limit)
values ('life-private', 'life-private', false, 20971520)
on conflict (id) do nothing;

-- Seed the sources so foreign keys work before the first connect.
insert into life_sources (id, ai_allowed) values
  ('manual', true), ('strava', false), ('garmin', false), ('oura', false), ('whoop', false),
  ('apple_health', true), ('hevy', true), ('withings', true),
  ('spotify', true), ('spotify_history', true), ('lastfm', true),
  ('simplefin', true), ('google_calendar', true), ('github', true), ('open_meteo', true)
on conflict (id) do nothing;

insert into life_meta (key, value) values
  ('timezone', '"America/New_York"'),
  ('units', '{"distance": "mi", "weight": "lb", "temp": "F"}')
on conflict (key) do nothing;
