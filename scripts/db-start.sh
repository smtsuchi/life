#!/usr/bin/env bash
# Start the local Supabase stack. If GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are in .env.local,
# local Google sign-in is turned on with them (the Google client needs the redirect URI
# http://127.0.0.1:54321/auth/v1/callback). Extra args go to `supabase start`.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f .env.local ]; then set -a; . ./.env.local; set +a; fi
if [ -n "${GOOGLE_CLIENT_ID:-}" ] && [ -n "${GOOGLE_CLIENT_SECRET:-}" ]; then
  export SUPABASE_AUTH_EXTERNAL_GOOGLE_ENABLED=true
  export SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID"
  export SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET="$GOOGLE_CLIENT_SECRET"
  echo "Local Google sign-in: on"
fi
exec supabase start -x realtime,imgproxy,edge-runtime,logflare,vector,supavisor,studio,postgres-meta "$@"
