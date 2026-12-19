# CLAUDE.md

Guidance for Claude Code in this repo.

## What this is

A private, single-user life dashboard for 2027 (health, fitness, food, goals, work, money, music…), deployed on Vercel at `life.<domain>`. Sibling projects with the same stack and conventions: `../wedding` (Next.js + Supabase + Tailwind, Supabase Auth middleware, Vercel cron keep-alive) and `../nyc_travel` (server-only Supabase access through `/api`, `lib/server.ts` helpers, passcode/edit gating, MapLibre).

**Read first:** `docs/PLAN.md` (architecture, auth model, roadmap), then `docs/DATA_MODEL.md` before touching the schema, `docs/QUICK_CAPTURE.md` before touching ingest or MCP, and `docs/INTEGRATIONS.md` before adding a source.

## Commands (once scaffolded)

- `npm run dev` · `npm run build` · `npm run lint` · `npx tsc --noEmit`

## Rules

- **Next.js version:** read the guide in `node_modules/next/dist/docs/` for the installed version before writing framework code; don't rely on memory (same note as `../wedding/AGENTS.md`).
- **Privacy:** every page is behind auth except `/login`, `/share/*`, and the token-authenticated `/api/{ingest,webhooks,mcp,email,cron}/*`. Never add an unauthenticated read endpoint for life data.
- **DB access:** the browser never talks to Supabase. All reads and writes go through server code using the secret key (`lib/db.ts`). Every `life_*` table has RLS on with no policies and grants revoked from `anon`/`authenticated`; keep it that way in new migrations.
- **Migrations:** new numbered files in `supabase/migrations/`, idempotent (`if not exists`), prefix every object `life_`, index every FK, money as `numeric`, `timestamptz` + local `date`.
- **Sources:** one adapter per provider in `lib/sources/`, mapping to the normalized tables. Upserts are idempotent on `(source_id, source_ref)`. Record every run in `life_sync_runs`.
- **AI gating:** only send data to Claude from sources where `life_sources.ai_allowed = true` and rows not marked `private`. Strava, Oura and Spotify are `false` by their API terms.
- **Claude API:** use `@anthropic-ai/sdk`, model `claude-opus-5-5`, structured outputs (`output_config.format`) for extraction, and `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`). Load the `claude-api` skill before writing that code.
- **Secrets:** OAuth tokens are stored encrypted (`lib/crypto.ts`, `TOKEN_ENCRYPTION_KEY`). Ingest keys are stored as sha256 hashes. Never log tokens or full payloads containing them.
- **Spotify (Personal tier)**, from Spotify's agent guide (developer.spotify.com/personal/documentation/web-api/tutorials/building-with-ai):
  - The source of truth is the Personal OpenAPI spec (developer.spotify.com/reference/web-api/open-api-schema-personal.yaml). Call only endpoints in it; don't guess.
  - Only the app owner (needs Premium, or every call is a 403) and up to 5 users on the app's User Management page can use it. Personal, non-commercial use only.
  - Authorization Code flow on the server; the client secret stays server-side in env.
  - Redirect URIs must be https or `http://127.0.0.1:PORT/...`, never `localhost`. Tell the user the exact URI to add in the Dashboard.
  - Request only the scopes in use (currently `user-read-recently-played`, `user-read-currently-playing`).
  - Refresh tokens. If a refresh fails, the user re-authorizes.
  - On a 429 with `reason: QUOTA_EXCEEDED`, stop and don't retry automatically (the source pauses until a manual sync). Other 429s wait for `Retry-After`, a few tries at most. Cache responses.
  - On a 403, explain the likely cause: not on the allowlist, owner not Premium, or a missing scope.
  - Store Spotify content only as needed. Never feed it to an AI model (`ai_allowed = false`). Show the Spotify logo wherever Spotify content appears.
- **Units:** store canonical units (m, s, kg, °C), convert for display.
- **Charts:** follow the `dataviz` skill.

## Git

Use repo-level git config: name "Shoha", email "shoha.tsuchida@gmail.com". **Do not add Co-Authored-By lines to commits.** Vercel Hobby blocks deploys from unrecognized git authors (same rule as `../wedding`).
