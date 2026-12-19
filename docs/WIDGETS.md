# Widget catalog

Every page and widget idea. **P0** = Phase 0/1 core · **P1** = Q1 · **P2** = later · **P3** = fun extra.
The source column names the table or integration each widget reads (see INTEGRATIONS.md and DATA_MODEL.md).

All widgets share a `<Widget>` shell: title, a period switcher (D/W/M/Q/Y, where it applies), a "vs last period" delta, an empty state that says how to start tracking, and a "last synced" footnote. Charts follow the `dataviz` skill: one palette, works in light and dark, tabular numbers.

---

## 0. Global elements

| Widget | P | Notes |
|---|---|---|
| **Year progress bar** ("2027 is 37.4% done · day 135 of 365") | P0 | In the header |
| **Command bar** (⌘K): log anything ("ate…", "mood 7", "ran…"), jump to any page | P1 | Same parser as the MCP tools |
| **Quick-add FAB** on mobile: meal · check-in · win · expense · water | P0 | PWA |
| **Data freshness dots** per source | P0 | Red if a sync is stale |
| **Date scrubber**: view any past day as "Today" | P1 | |
| **Streak flame** in the header (longest active streak) | P2 | |

## 1. Today (home)

| Widget | P | Source |
|---|---|---|
| **Readiness card**: sleep score, HRV vs 30-day baseline, RHR, Body Battery/readiness → "green / yellow / red day" | P0 | metrics_daily |
| **Today's plan**: training plan workout, calendar events, bills due, habits pending | P1 | plan, calendar, recurring, habits |
| **Fuel today**: kcal and protein rings vs target, meals list with photos, water glasses | P0 | meals, entries |
| **Habit checklist** for today (tap to check) | P0 | habits |
| **Check-in prompt** (if not done): mood / energy / stress sliders + 1 line | P0 | entries |
| **Activity today**: steps ring, active minutes, today's run (mini map + pace) | P0 | metrics_daily, activities |
| **Money today**: spent today, safe-to-spend this month, any big transactions | P1 | transactions |
| **Now playing / last played** with artwork | P1 | Spotify |
| **On this day**: a year ago (2026 runs, songs, photos) | P2 | all |
| **Weather + daylight** and the best running window today | P2 | Open-Meteo |
| **Quote / intention of the day** you wrote | P3 | entries |

## 2. Year overview (`/2027`)

| Widget | P | Source |
|---|---|---|
| **Goal rings grid**: each 2027 goal with % complete vs % of year elapsed (ahead/behind) | P0 | goals |
| **Year in pixels**: 365 squares colored by mood (switchable: sleep score, steps, spend, miles) | P0 | entries / metrics |
| **Key totals**: miles run, workouts, books, net worth Δ, saved, hours of music | P0 | multiple |
| **Monthly scorecard table**: rows = months, cols = KPIs with color scale | P1 | rollups |
| **Wins timeline**: every win/accomplishment on a horizontal year timeline | P1 | accomplishments |
| **Life balance radar**: health / fitness / career / money / relationships / fun / growth (monthly self-rating) | P2 | entries |
| **Quarter review cards**: Q1–Q4 summaries (Claude-written, AI-allowed data only) | P2 | reviews |

## 3. Health and body

| Widget | P | Source |
|---|---|---|
| **Sleep duration + stages** stacked bars, 30/90 days, with the target line | P0 | metrics_daily |
| **Sleep consistency**: bedtime/wake-time scatter band (social jet lag) | P1 | metrics_daily |
| **Sleep debt** running total vs need | P1 | derived |
| **HRV trend** with 7-day rolling + personal baseline band | P0 | metrics_daily |
| **Resting HR trend** (plus an "elevated RHR = possible illness" flag) | P0 | metrics_daily |
| **Readiness / recovery calendar heatmap** | P1 | metrics_daily |
| **Steps**: daily bars, 10k line, monthly average, yearly total | P0 | metrics_daily |
| **Weight + body fat** with a 7-day trend (smoothed EWMA, ignores water noise) and goal | P0 | metrics_daily |
| **Body measurements** (waist, etc.) monthly | P2 | entries |
| **VO2 max trend** + fitness age | P1 | Garmin |
| **Stress / Body Battery** daily | P2 | Garmin/Oura |
| **Skin temperature deviation** (illness/cycle signal) | P2 | Oura |
| **SpO2 / respiration rate** | P3 | wearable |
| **Biomarkers panel**: each lab marker sparkline with reference range shading | P2 | biomarkers |
| **Sick / injury log** + days lost | P1 | entries |
| **Medications / supplements adherence** | P2 | habits |
| **Doctor/dentist/eye checkups due** | P2 | entries |
| **Glucose overlay on meals** (CGM experiment) | P3 | Dexcom |
| **Alcohol-free days** streak + drinks per week vs HRV | P1 | entries |
| **Caffeine timing vs sleep latency** | P2 | entries + sleep |
| **Sunlight / outdoor time** | P3 | Apple Health |

## 4. Running

| Widget | P | Source |
|---|---|---|
| **2027 mileage goal tracker**: cumulative line vs goal pace line (ahead by X mi) | P0 | activities |
| **Weekly mileage bars** (with long-run share) | P0 | activities |
| **Run calendar heatmap** (GitHub-style, intensity = miles) | P0 | activities |
| **Recent runs list**: map thumbnail, distance, pace, HR, elevation, weather, shoe | P0 | activities |
| **Personal records board**: 1mi, 5K, 10K, half, marathon (all-time + 2027), with dates | P0 | Strava best efforts |
| **Race calendar**: upcoming races with countdown, goal time, training block | P1 | races |
| **Race results history** with finish-time trend | P1 | races |
| **Training load / ACWR**: acute:chronic workload ratio with injury-risk zone shading | P1 | derived |
| **Pace vs HR efficiency** (aerobic decoupling over months: getting fitter?) | P1 | activities |
| **Pace zones / HR zones distribution** (80/20 check) | P1 | activities streams |
| **Easy pace trend** at a fixed HR | P2 | activities |
| **Heatmap of all routes** (every 2027 run overlaid on a MapLibre map) | P1 | polylines |
| **Shoe mileage**: each pair's miles with a retire-at-400–500 warning | P1 | Strava gear |
| **Time of day you run** (radial clock) | P2 | activities |
| **Running conditions**: coldest/hottest/rainiest runs | P2 | weather |
| **Cadence / ground contact / vertical oscillation** trends | P2 | Garmin |
| **Race predictor** (Riegel formula / Garmin) | P2 | derived |
| **Elevation gained this year** ("you've climbed 1.4 Everests") | P2 | activities |
| **Streak**: consecutive days/weeks with a run | P1 | activities |
| **Kudos received** | P3 | Strava |

## 5. Strength and other training

| Widget | P | Source |
|---|---|---|
| **Workouts per week** by type (run, lift, cross, yoga, rest) | P0 | activities |
| **Strength volume** (sets × reps × weight) per muscle group per week | P1 | Hevy sets |
| **Lift PR board**: estimated 1RM per lift (Epley) over time | P1 | sets |
| **Muscle group heat body map** (which groups were trained this week) | P2 | sets |
| **Mobility / stretching minutes** | P2 | entries |
| **Training balance**: running vs strength vs rest ratio | P1 | activities |
| **Consistency calendar** for workouts | P0 | activities |
| **Pull-ups / push-ups challenge counter** | P3 | entries |

## 6. Food

| Widget | P | Source |
|---|---|---|
| **Daily macros**: kcal / protein / carbs / fat stacked vs target | P0 | meals |
| **Protein streak** (days hitting the protein goal) | P0 | meals |
| **Meal log timeline** with photos, tap to edit items | P0 | meals |
| **Energy balance**: intake vs expenditure (wearable kcal) → predicted weight trend | P1 | meals + metrics |
| **Top foods / most-eaten meals** | P1 | meal items |
| **Eating window** (first/last meal times; late-eating vs sleep) | P2 | meals |
| **Fiber, sugar, sodium** micronutrients | P2 | meal items |
| **Eating out vs home-cooked ratio** + linked dining spend | P1 | meals + transactions |
| **Fueling for long runs** (carbs the day before vs long-run performance) | P2 | meals + activities |
| **Water intake** | P1 | entries |
| **Grocery spend per week** | P2 | transactions |
| **Recipe book** (meals you log often → one tap to re-log) | P1 | meals |

## 7. Mind

| Widget | P | Source |
|---|---|---|
| **Mood / energy / stress** lines with weekly averages | P0 | entries |
| **Mood year-in-pixels** | P0 | entries |
| **What lifts my mood**: avg mood by tag (ran, saw friends, drank, worked late…) | P2 | entries + derived |
| **Journal** feed + search + "on this day" | P1 | journal |
| **Gratitude jar** (random past gratitude entry) | P2 | entries |
| **Meditation minutes** | P2 | Apple Health |
| **Screen time** weekly | P3 | entries |
| **Deep work hours** | P2 | work_log / RescueTime |
| **Learning log** (courses, hours, languages: Duolingo streak) | P2 | entries |
| **Reading time** | P2 | entries |

## 8. Goals and habits

| Widget | P | Source |
|---|---|---|
| **Goal tree**: 2027 goal → Q key results → this week's targets, with auto progress | P0 | goals |
| **Goal detail page**: chart of the linked metric, milestones, notes, confidence history | P1 | goals |
| **Habit grid**: each habit × days (streaks, completion %) | P0 | habits |
| **Habit strength score** (decaying, forgives one miss, like Loop Habit Tracker) | P1 | derived |
| **Weekly targets** (e.g. 3 lifts, 35 mi, 2 social nights) as progress bars | P0 | goals |
| **Bucket list 2027**: checklist with photos when done | P1 | goals |
| **"Firsts" of 2027** (first marathon, first time doing X) | P2 | accomplishments |
| **Anti-goals / things to quit** with days-since counters | P2 | entries |
| **Wins log / accomplishments feed** with filters by area | P0 | accomplishments |
| **Reflection prompts**: weekly / monthly / quarterly forms | P1 | reviews |

## 9. Work and career

| Widget | P | Source |
|---|---|---|
| **Work log** (daily highlights, hours) | P1 | work_log |
| **Brag doc**: accomplishments filtered to work, exportable as markdown for reviews | P1 | accomplishments |
| **Hours worked per week** (with a burnout line) | P1 | work_log |
| **Meeting load vs focus time** | P3 | calendar |
| **MRs shipped / reviewed per month** | P3 | GitLab (policy permitting) |
| **Career timeline**: role, salary, raises, promotions, certifications | P2 | career |
| **Skills / learning tracker** | P2 | entries |
| **PTO tracker**: days used / remaining, days off planned | P1 | entries |
| **Side projects**: commits (GitHub), deploys (Vercel), sites live | P2 | GitHub |

## 10. Money

| Widget | P | Source |
|---|---|---|
| **Net worth** over time (assets vs liabilities stacked) | P0 | balances |
| **Accounts list** with balances, last synced | P0 | accounts |
| **Cash flow**: income vs spending per month, net saved | P0 | transactions |
| **Savings rate** (monthly and YTD) vs goal | P0 | derived |
| **Spending by category** (donut + month-over-month bars) | P0 | transactions |
| **Budget pace bars** per category ("62% spent, 48% of month") | P1 | budgets |
| **Safe to spend** this month after bills and savings goals | P1 | derived |
| **Subscriptions** (Rocket Money-style): each recurring charge, amount, cadence, next date, yearly cost, price-change alerts, "last used?" note | P0 | recurring |
| **Upcoming bills calendar** | P1 | recurring |
| **Recent transactions** with categorize/split/note/tag | P0 | transactions |
| **Merchant leaderboard** (where your money goes) | P1 | transactions |
| **Paychecks**: each stub's waterfall gross → taxes → 401k → benefits → net | P0 | paychecks |
| **YTD income + tax withholding** → projected refund/owed | P2 | paychecks |
| **401k / IRA / HSA contributions** vs annual limits | P1 | paychecks + balances |
| **Investments**: holdings, allocation, performance | P2 | SnapTrade |
| **Sinking funds / savings goals**: emergency fund months, travel, wedding/honeymoon, house | P1 | goals + balances |
| **No-spend days** streak | P2 | transactions |
| **Spending heatmap calendar** | P1 | transactions |
| **Unusual spend alert** | P2 | derived |
| **Debt payoff tracker** (if any) | P2 | balances |
| **Credit score trend** | P3 | entries |
| **Price of my habits** (coffee/year, dining/year, subscriptions/year) | P2 | derived |
| **Cost per run / cost per mile** (shoes, races, gear ÷ miles) | P3 | derived |
| **Financial independence progress** (FI number, years to FI at current savings rate) | P2 | derived |

## 11. Music and media

| Widget | P | Source |
|---|---|---|
| **Now playing** (live) | P0 | Spotify |
| **Top artists / tracks / albums** this week, month, year | P0 | Last.fm / listens |
| **Listening hours per day** heatmap | P1 | listens |
| **Listening clock** (when you listen) | P2 | listens |
| **New artists discovered in 2027** | P1 | listens |
| **Genre mix over time** (artist tags from Last.fm) | P2 | Last.fm |
| **Running soundtrack**: songs played during runs (join listens × activity times) | P1 | listens + activities |
| **Song of the month** (most played) | P1 | listens |
| **Obsessions**: tracks played 10+ times in a week | P2 | listens |
| **Books**: reading now, finished, pages/year goal, ratings | P2 | Hardcover / entries |
| **Movies and TV** log, ratings, hours | P2 | Trakt / Letterboxd |
| **Games** playtime | P3 | Steam |
| **Podcasts** | P3 | entries |

## 12. Travel, places and people

| Widget | P | Source |
|---|---|---|
| **Travel map**: trips, cities, states, countries in 2027 (MapLibre) | P2 | trips / places |
| **Days away from home** | P2 | trips |
| **Places visited / new restaurants tried** | P2 | entries / Swarm |
| **Flights**: miles, airports, time in air | P3 | entries |
| **People**: who you saw and how often, last-seen tracker, "reach out" nudge | P2 | people log |
| **Birthdays and anniversaries** upcoming | P2 | contacts |
| **Social nights per week** | P2 | entries |
| **Date nights** | P2 | entries |
| **Photo of the day** grid (1 second every day style) | P3 | storage |

## 13. Insights

| Widget | P | Source |
|---|---|---|
| **Correlation explorer**: pick any 2 metrics → scatter + r + lag (e.g. alcohol → HRV next day) | P1 | derived |
| **Auto-found insights** cards (top significant correlations this month) | P2 | derived + Claude |
| **Weekly review** page / email | P1 | Claude |
| **Ask my data** chat | P2 | Claude + SQL tools |
| **Anomalies** (RHR spike, spend spike, sleep crash) | P2 | derived |
| **Best days analysis**: what your top-10% mood days have in common | P2 | derived |
| **Forecasts**: projected year-end miles, net worth, weight | P2 | derived |

## 14. Wrapped (`/wrapped`)

| Widget | P | Source |
|---|---|---|
| Animated story cards: total miles, longest run, PRs, top song/artist, hours listened, books, best sleep month, longest streak, money saved, net worth Δ, places, wins | P3 | all |
| 9:16 export mode for Instagram stories (the nyc_travel reel trick) | P3 | — |
| "Letter to 2028 me" (written in Dec, shown on Jan 1, 2028) | P3 | entries |

## 15. Settings and admin

| Page | P |
|---|---|
| Connections (connect/disconnect, last sync, sync now, error log) | P0 |
| API keys (create/revoke, scopes, last used) | P0 |
| Targets (kcal, protein, steps, sleep, mileage, savings rate, budgets) | P0 |
| Goals and habits editor | P0 |
| Categories and rules (merchant → category) | P1 |
| Import (CSV, Apple Health zip, Spotify history, pay stub PDFs) | P1 |
| Export all data (JSON/CSV zip) | P1 |
| Public share cards (toggle per card) | P3 |
