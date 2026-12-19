import { after, connection, NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { safeEqual } from "@/lib/crypto";
import { getSource, withSyncRun } from "@/lib/sources/common";
import * as strava from "@/lib/sources/strava";

/**
 * Strava webhook.
 * GET: subscription validation (echo hub.challenge when the verify token matches).
 * POST: activity create/update/delete events. Strava wants a 200 within 2 s,
 * so the work runs after the response.
 */
export async function GET(req: NextRequest) {
  await connection();
  const sp = req.nextUrl.searchParams;
  const expected = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN || "";
  if (sp.get("hub.mode") !== "subscribe" || !expected || !safeEqual(sp.get("hub.verify_token") || "", expected))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json({ "hub.challenge": sp.get("hub.challenge") });
}

type Event = { object_type: "activity" | "athlete"; object_id: number; aspect_type: "create" | "update" | "delete"; owner_id: number; updates?: Record<string, string> };

export async function POST(req: NextRequest) {
  const ev = (await req.json().catch(() => null)) as Event | null;
  if (!ev?.object_type) return NextResponse.json({ ok: true });

  after(async () => {
    const src = await getSource("strava");
    // Only accept events for the connected athlete.
    if (src.status === "disconnected" || (src.config as { athlete_id?: number })?.athlete_id !== ev.owner_id) return;
    await db().from("life_raw_payloads").insert({ source_id: "strava", payload: ev });
    if (ev.object_type === "athlete" && ev.updates?.authorized === "false") {
      await db().from("life_sources").update({ status: "disconnected", tokens_enc: null }).eq("id", "strava");
      return;
    }
    if (ev.object_type !== "activity") return;
    await withSyncRun("strava", "webhook", () =>
      ev.aspect_type === "delete" ? strava.deleteActivity(ev.object_id) : strava.syncActivity(ev.object_id),
    );
  });
  return NextResponse.json({ ok: true });
}
