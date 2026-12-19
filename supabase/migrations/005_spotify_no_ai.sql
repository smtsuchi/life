-- 005: Spotify content must never feed an AI model (Spotify Developer Terms; the
-- Personal-tier OpenAPI spec also marks top items with a MachineLearning policy).
-- Keep Spotify rows out of everything sent to Claude. Idempotent.

update life_sources set ai_allowed = false where id in ('spotify', 'spotify_history') and ai_allowed;
