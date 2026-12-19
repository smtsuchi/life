import { type NextRequest } from "next/server";
import { requireCron } from "@/lib/auth";
import { json, route } from "@/lib/http";
import { syncAll, syncSource } from "@/lib/sources/registry";

/**
 * Pull one source (or `all`). Called every 15-30 min by Supabase pg_cron
 * (see supabase/migrations/003_schedules.sql) with Authorization: Bearer $CRON_SECRET.
 */
async function handle(req: NextRequest, ctx: RouteContext<"/api/sync/[provider]">) {
  requireCron(req);
  const { provider } = await ctx.params;
  return json(provider === "all" ? await syncAll() : await syncSource(provider));
}

export const POST = route(handle);
export const GET = route(handle);
