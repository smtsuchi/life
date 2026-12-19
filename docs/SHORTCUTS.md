# iOS Shortcuts recipes

Every recipe is the same shape: one **Get Contents of URL** action that POSTs JSON to `https://life.<domain>/api/ingest/<kind>`, then **Speak Text** or **Show Notification** with the response's `speech` field. That makes each one work from Siri, the Action button, a Home Screen icon, an NFC tag, or a Watch complication.

## One-time setup

1. Dashboard → **Settings → API keys** → create a key named "iPhone Shortcuts" with *write* and *read*. Copy it; it's shown once.
2. In Shortcuts, make a shortcut called **Life key** containing a single **Text** action with the key. Other shortcuts get it with **Run Shortcut → Life key**, so rotating the key means editing one place.
3. Every request uses:
   - Method `POST` (or `GET` for `today`)
   - Header `Authorization`: `Bearer <Life key output>`
   - Header `X-Life-Channel`: `shortcut` (or `siri`, `nfc`, `watch`; shows where an entry came from)
   - Request body: JSON

Responses are JSON with a `speech` string. On an error you get `{ "error", "message" }` and a non-2xx status. Add **If** on `error` to speak the message.

## Recipes

| Shortcut | Endpoint | Body | Notes |
|---|---|---|---|
| **Log anything** | `/api/ingest/text` | `{ "text": <Dictated Text> }` | Claude splits "ran 5 easy, mood 8, two coffees" into separate records. Best one to put on the Action button. |
| **Log food** | `/api/ingest/meal` | `{ "text": <Dictated Text> }` | Claude estimates macros and checks them against USDA. Add `"photo"` (base64 JPEG from **Take Photo → Base64 Encode**) to log from a picture. |
| **Water** | `/api/ingest/entry` | `{ "kind": "water", "value": 1 }` | Good NFC tag on the water bottle. |
| **Coffee** | `/api/ingest/entry` | `{ "kind": "caffeine", "value": 95 }` | mg. |
| **Weight** | `/api/ingest/entry` | `{ "kind": "weight", "value": <Number> }` | lb by default (or `"unit": "kg"`); stored as kg. |
| **Check-in** | `/api/ingest/checkin` | `{ "mood": n, "energy": n, "stress": n, "note": "…" }` | 1–10. `mood` is required; the rest are optional. Use **Ask for Input (Number)** for each. |
| **Habit done** | `/api/ingest/habit` | `{ "habit": "Stretch" }` | Unknown names return 404 with the list of existing habits; add `"create": true` to make one. |
| **Win** | `/api/ingest/win` | `{ "title": <Text>, "area": "career" }` | Areas: life, career, fitness, health, money, relationships, fun, growth. |
| **Workout** | `/api/ingest/workout` | `{ "type": "strength", "duration_min": 45 }` | Optional `"sets": [{ "exercise", "reps", "weight", "unit": "lb" }]`. Runs come from Strava; use this for anything Strava doesn't see. |
| **Cash spend** | `/api/ingest/expense` | `{ "amount": 20, "merchant": "Barber tip" }` | For cash and Venmo, which bank sync misses. |
| **Saw people** | `/api/ingest/people` | `{ "names": ["Mike"], "what": "dinner" }` | |
| **Work note** | `/api/ingest/work` | `{ "highlights": <Text> }` | Appended to today's work log. |
| **Undo** | `/api/ingest/undo` | `{}` | Removes the newest meal, entry, win, manual workout or expense from the last hour. |
| **Today** | `GET /api/ingest/today` | none | Compact JSON for a widget (e.g. Scriptable): kcal, protein, water, habits, miles. Needs the *read* scope. |

## Automations

- **NFC tags** (Shortcuts → Automation → NFC): water bottle → Water, coffee machine → Coffee, gym bag → Workout, bathroom scale → Weight.
- **Time of day**: 9 pm → Check-in (set to *Run immediately* plus a notification prompt).
- **Arrive at gym / leave work**: Workout or Work note prompts.
- **Health Auto Export** handles Apple Health metrics on its own schedule (see [`INTEGRATIONS.md`](INTEGRATIONS.md)); no Shortcut needed.

## Test from a terminal

```bash
curl -X POST https://life.<domain>/api/ingest/entry \
  -H "Authorization: Bearer $LIFE_KEY" -H "Content-Type: application/json" \
  -d '{"kind":"water","value":1}'
```
