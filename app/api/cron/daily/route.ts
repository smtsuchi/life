import { connection, type NextRequest } from "next/server";
import { requireCron } from "@/lib/auth";
import { db } from "@/lib/db";
import { json, route } from "@/lib/http";
import { syncAll } from "@/lib/sources/registry";

/**
 * Daily housekeeping, called by Vercel Cron (vercel.json). Vercel sends
 * Authorization: Bearer $CRON_SECRET automatically.
 *  - safety-net sync of every source (pg_cron does the frequent ones)
 *  - prune expired OAuth codes/tokens and old unpinned raw payloads
 *  - keeps the free Supabase project from pausing
 */
export const GET = route(async (req: NextRequest) => {
  await connection();
  requireCron(req);
  const now = new Date().toISOString();
  const ninetyDays = new Date(Date.now() - 90 * 86400_000).toISOString();
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  await Promise.all([
    db().from("life_oauth_codes").delete().lt("expires_at", now),
    db().from("life_oauth_tokens").delete().lt("expires_at", weekAgo),
    db().from("life_raw_payloads").delete().eq("pinned", false).lt("received_at", ninetyDays),
    db().from("life_sync_runs").delete().lt("started_at", ninetyDays),
  ]);
  return json({ ok: true, sync: await syncAll() });
});
