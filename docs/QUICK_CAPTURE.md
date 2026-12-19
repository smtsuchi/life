# Quick capture: getting data in with the least effort

If logging takes more than about 10 seconds, you'll stop doing it by February. So every manual data type gets **several ways in**, all writing to the same tables through one shared validation layer (`lib/capture/*`).

```
Claude app (MCP) ─┐
iOS Shortcut / Siri ┤
Action button / NFC ┤──► lib/capture/{meal,entry,win,workout,expense,…}.ts ──► life_* tables
Web ⌘K / FAB       ─┤        (validate → normalize → enrich → insert)
Email to log@      ─┤
curl / scripts     ─┘
```

---

## 1. MCP server: talk to Claude, data lands in the dashboard

**Endpoint:** `https://life.<domain>/api/mcp` (Streamable HTTP, built with `mcp-handler`).
**Connect:** Claude app → Settings → Connectors → *Add custom connector* → paste the URL → sign in (OAuth with your Supabase user). It works on the phone too, so you can tell Claude what you ate from anywhere.

**Key idea:** over MCP, **the Claude you're chatting with does the understanding**. You say "chipotle bowl, double chicken, no rice, guac", and Claude estimates the items and macros and calls `log_meal` with structured data. The server doesn't need its own LLM call for this path; it just validates, optionally cross-checks against USDA, and stores the meal.

### Tools

| Tool | Input (abridged) | Example utterance |
|---|---|---|
| `log_meal` | `eaten_at?`, `description`, `items[{name, qty, unit, kcal, protein_g, carbs_g, fat_g, fiber_g?}]`, `meal_type?`, `photo_url?`, `confidence` | "lunch: chipotle bowl double chicken no rice guac" |
| `log_entry` | `kind` (mood, energy, stress, water, caffeine, alcohol, weight, symptom, supplement, meditation, note, gratitude, sleep_quality…), `value?`, `text?`, `tags?`, `at?` | "mood 7, energy 5, stressed about the deploy" / "2 beers" / "had 3 glasses of water" |
| `check_habit` | `habit` (fuzzy name), `date?`, `done` | "did my stretching" |
| `log_win` | `title`, `area`, `impact?`, `link?`, `date?` | "win: got the MR for the payments refactor merged" |
| `log_work` | `date?`, `hours?`, `highlights`, `blockers?`, `focus_rating?` | "work today: 8h, shipped X, 3 reviews, blocked on Y" |
| `log_workout` | `type`, `start`, `duration_min`, `notes`, `sets?[{exercise, reps, weight, unit}]` | "lifted: bench 3x8 155, rows 3x10 120" |
| `log_expense` | `amount`, `merchant`, `category?`, `note?`, `paid_with` (cash/venmo) | "paid $20 cash for a haircut tip" |
| `log_paycheck` | parsed stub fields, or `file_url` | (attach a stub PDF) "log this paycheck" |
| `log_person` | `name`, `what`, `date?` | "had dinner with Mike and Sarah" |
| `log_media` | `kind`, `title`, `status`, `rating?` | "finished Project Hail Mary, 5 stars" |
| `add_goal` / `update_goal` | goal fields / `progress`, `note`, `confidence` | "bump my half-marathon goal confidence to 70%" |
| `get_today` | — | "how am I doing today?" (macros left, habits pending, readiness) |
| `get_summary` | `period`, `areas[]` | "summarize my week" (**AI-allowed sources only**, see PLAN §7) |
| `query_metric` | `metric`, `from`, `to`, `agg` | "what's my average sleep this month?" |
| `search_log` | `q`, `kinds[]` | "when did I last see Mike?" |
| `undo_last` | — | "undo that" |

**Resources/prompts (optional):** a `daily-checkin` prompt that walks you through mood, energy, wins and gratitude in one go, and a `weekly-review` prompt.

Every tool returns a short confirmation with what was stored (e.g. "Logged lunch: 820 kcal · 72g protein · day total 1,640 / 2,600 kcal, 131 / 170 g protein"), so Claude can show running totals.

**Auth note:** claude.ai custom connectors need OAuth 2.1 (redirect URL `https://claude.ai/api/mcp/auth_callback`). Claude Code can use a bearer header instead, the quickest way to start testing before the OAuth flow exists. See the [Vercel MCP guide](https://vercel.com/docs/mcp/build/nextjs) and [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

## 2. REST ingest API (Shortcuts, scripts, anything)

All endpoints are `POST`, take `Authorization: Bearer <ingest key>` (made in Settings, hashed at rest, scoped) and return the stored record.

| Endpoint | Body | Server-side AI? |
|---|---|---|
| `/api/ingest/meal` | `{ text, photo?: base64, eaten_at? }` | **Yes**: Claude turns the text/photo into items + macros (structured output), cross-checked with USDA FDC |
| `/api/ingest/meal/barcode` | `{ upc, servings }` | No: Open Food Facts |
| `/api/ingest/entry` | `{ kind, value?, text?, tags? }` | No |
| `/api/ingest/checkin` | `{ mood, energy, stress, note? }` | No |
| `/api/ingest/habit` | `{ habit, done }` | No |
| `/api/ingest/win` | `{ title, area? }` | Optional: auto-area |
| `/api/ingest/expense` | `{ amount, merchant, note? }` | Optional: auto-category |
| `/api/ingest/paystub` | multipart PDF | **Yes**: extraction |
| `/api/ingest/document` | multipart (lab PDF, receipt, screenshot) | **Yes**: classify + extract |
| `/api/ingest/text` | `{ text }`, **free-form anything** ("ran 5 easy, mood 8, ate a bagel") | **Yes**: Claude splits it into multiple typed records |
| `/api/widget` (GET) | — | Compact JSON for the Scriptable home-screen widget |

`/api/ingest/text` is the universal one: a single Siri dictation can log several things at once.

### Meal parsing (server path)

1. Claude (`claude-opus-5-5`, adaptive thinking, low effort, structured output schema `MealParse`) gets: the text, an optional photo, your "usual meals" list (for "my usual oatmeal"), and the time.
2. It returns items with qty/unit, estimated macros, a confidence score, and an FDC search term per item.
3. The server looks up FDC for low-confidence generic items and adjusts.
4. It stores `life_meals` + `life_meal_items` and keeps the raw text and photo for re-parsing later.
5. Edit in the web UI; edits feed "usual meals" so the next parse is better.

## 3. iOS Shortcuts (ship these as iCloud links in Settings)

| Shortcut | Trigger | What it does |
|---|---|---|
| **Log meal** | Siri "log meal", Action button, Back Tap | Dictate → `POST /ingest/meal` → speaks back kcal/protein |
| **Meal photo** | Share sheet from Camera/Photos | Photo → `/ingest/meal` with an optional caption |
| **Scan barcode** | Home screen | Scan → servings → `/ingest/meal/barcode` |
| **Check in** | **Automation daily at 9pm** (notification) | 3 menus (mood/energy/stress 1–10) + dictated note |
| **Log anything** | Siri "log it" | Dictate → `/ingest/text` |
| **Water +1** | Home-screen icon / NFC | `/ingest/entry {kind:water, value:1}` |
| **Win** | Siri "log a win" | Dictate → `/ingest/win` |
| **Coffee** | NFC tag on the coffee machine | `/ingest/entry {kind:caffeine, value:95}` |
| **Gym check-in** | **Automation: arrive at gym** (location) | Checks the "gym" habit |
| **Pay stub** | Share sheet from Files/Mail | PDF → `/ingest/paystub` |
| **Weekly weigh-in** | Automation (if no smart scale) | Number → `/ingest/entry {kind:weight}` |

### NFC tags (~$10 for a pack)

Stick them on things: the water bottle, the coffee machine, the vitamins bottle (supplement habit), the yoga mat (stretching habit), the bedside table (tap = "going to bed", which logs bedtime even without a wearable), the front door (left/arrived). iOS Personal Automation → NFC → run the shortcut without asking.

## 4. Email in: `log@<domain>`

Cloudflare Email Routing → Email Worker → `POST /api/email/inbound` (shared secret). Forward:

- **Pay stub notification emails** (with PDF) → paycheck
- **Receipts** (Amazon, Uber, DoorDash, Instacart) → itemized expense + meal (for delivery)
- **Lab results** → biomarkers
- **Race registration / results** → race calendar
- **Flight confirmations** → travel
- **Anything else** → Claude classifies it, or it falls into an "inbox" for review

Only whitelisted sender addresses (you) are accepted.

## 5. Web UI

- **⌘K command bar**: type "ate 2 eggs and toast", "mood 6", "$12 lunch", "win: …". It uses the same `/ingest/text` parser and shows a preview to confirm.
- **Floating + button** on mobile (PWA installed to the home screen).
- **Inline edit everywhere**: tap any number to fix it.

## 6. Passive (zero-effort) capture recap

Things you never have to log by hand once set up: runs (Strava/Garmin), sleep/HRV/steps (wearable), weight (smart scale), music (Spotify → Last.fm), transactions and balances (SimpleFIN), workouts with sets (Hevy, if you log there), calendar/social (Google Calendar), location/places (Overland, optional), weather (Open-Meteo).

## 7. Prompts that keep the habit alive

- 9pm check-in notification (Shortcut automation)
- A Sunday review email that pre-fills the week, so you only add reflections
- A "you haven't logged lunch" nudge at 3pm on weekdays (optional, via Pushover/ntfy or a Shortcut)
- A streak-at-risk nudge at 8pm
