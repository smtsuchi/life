import "server-only";
import { db, ok } from "../db";
import { need, siteUrl } from "../env";
import { getJson, getSource, loadTokens, saveTokens, setCursor, type OAuthTokens } from "./common";

/**
 * Strava: OAuth, webhook-driven activity sync, and backfill.
 * API terms (2026): data may only be shown to the athlete and not used in AI
 * features, so life_sources.strava.ai_allowed stays false.
 * https://developers.strava.com/docs/reference/
 */

const API = "https://www.strava.com/api/v3";
export const STRAVA_SCOPES = ["read", "activity:read_all", "profile:read_all"];

export const redirectUri = () => `${siteUrl()}/api/connect/strava/callback`;

export function authorizeUrl(state: string) {
  const u = new URL("https://www.strava.com/oauth/authorize");
  u.search = new URLSearchParams({
    client_id: need("STRAVA_CLIENT_ID"), redirect_uri: redirectUri(), response_type: "code",
    approval_prompt: "auto", scope: STRAVA_SCOPES.join(","), state,
  }).toString();
  return u.toString();
}

type StravaTokens = OAuthTokens & { athlete_id?: number };

async function tokenRequest(params: Record<string, string>) {
  const { data } = await getJson<{ access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number; firstname?: string } }>(
    "https://www.strava.com/oauth/token",
    { method: "POST", body: new URLSearchParams({ client_id: need("STRAVA_CLIENT_ID"), client_secret: need("STRAVA_CLIENT_SECRET"), ...params }) },
  );
  return data!;
}

export async function exchangeCode(code: string, scope: string | null) {
  const t = await tokenRequest({ code, grant_type: "authorization_code" });
  await saveTokens("strava", { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at, athlete_id: t.athlete?.id }, {
    scopes: scope?.split(",") ?? STRAVA_SCOPES,
    config: { athlete_id: t.athlete?.id, athlete_name: t.athlete?.firstname },
  });
}

/** Valid access token, refreshing when within 5 minutes of expiry. */
async function accessToken(): Promise<string> {
  const t = await loadTokens<StravaTokens>("strava");
  if (!t?.refresh_token) throw new Error("Strava not connected");
  if ((t.expires_at ?? 0) - 300 > Date.now() / 1000) return t.access_token;
  const r = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token });
  await saveTokens("strava", { ...t, access_token: r.access_token, refresh_token: r.refresh_token, expires_at: r.expires_at });
  return r.access_token;
}

const api = async <T,>(path: string) => (await getJson<T>(API + path, { headers: { Authorization: `Bearer ${await accessToken()}` } })).data as T;

// ───────────── Mapping ─────────────

const TYPE: Record<string, string> = {
  Run: "run", VirtualRun: "run", TrailRun: "trail_run", Ride: "ride", VirtualRide: "ride", GravelRide: "ride", MountainBikeRide: "ride", EBikeRide: "ride",
  Walk: "walk", Hike: "hike", WeightTraining: "strength", Crossfit: "strength", Workout: "other", Yoga: "yoga", Pilates: "mobility",
  Swim: "swim", RockClimbing: "climb", Soccer: "sport", Tennis: "sport", Pickleball: "sport", Basketball: "sport",
};

type StravaActivity = {
  id: number; name: string; sport_type: string; type: string; start_date: string; start_date_local: string;
  elapsed_time: number; moving_time: number; distance: number; total_elevation_gain: number;
  average_heartrate?: number; max_heartrate?: number; average_cadence?: number; calories?: number; kilojoules?: number;
  suffer_score?: number; perceived_exertion?: number; gear_id?: string | null; description?: string | null;
  map?: { summary_polyline?: string; polyline?: string }; best_efforts?: { name: string; elapsed_time: number; moving_time: number; distance: number; pr_rank?: number | null }[];
};

async function gearId(ref: string | null | undefined): Promise<number | null> {
  if (!ref) return null;
  const { data } = await db().from("life_gear").select("id").eq("source_id", "strava").eq("source_ref", ref).maybeSingle();
  if (data) return data.id;
  const g = ok(await db().from("life_gear").insert({ source_id: "strava", source_ref: ref, name: ref }).select("id").single());
  return g.id;
}

async function toRow(a: StravaActivity) {
  return {
    source_id: "strava",
    source_ref: String(a.id),
    type: TYPE[a.sport_type] ?? TYPE[a.type] ?? "other",
    name: a.name,
    start_at: a.start_date,
    date: a.start_date_local.slice(0, 10), // Strava's local wall-clock date, correct when traveling
    duration_s: a.elapsed_time,
    moving_s: a.moving_time,
    distance_m: a.distance || null,
    elevation_gain_m: a.total_elevation_gain ?? null,
    avg_hr: a.average_heartrate ? Math.round(a.average_heartrate) : null,
    max_hr: a.max_heartrate ? Math.round(a.max_heartrate) : null,
    avg_cadence: a.average_cadence ?? null,
    kcal: a.calories ? Math.round(a.calories) : a.kilojoules ? Math.round(a.kilojoules / 4.184 / 0.24) : null,
    training_load: a.suffer_score ?? null,
    perceived_effort: a.perceived_exertion ? Math.min(10, Math.max(1, Math.round(a.perceived_exertion))) : null,
    polyline: a.map?.summary_polyline || a.map?.polyline || null,
    gear_id: await gearId(a.gear_id),
    best_efforts: a.best_efforts?.map((b) => ({ name: b.name, elapsed_s: b.elapsed_time, distance_m: b.distance, pr_rank: b.pr_rank ?? null })) ?? null,
    notes: a.description ?? null,
    raw: a,
    updated_at: new Date().toISOString(),
  };
}

async function upsertActivities(list: StravaActivity[]) {
  if (!list.length) return 0;
  const rows = [];
  for (const a of list) rows.push(await toRow(a));
  ok(await db().from("life_activities").upsert(rows, { onConflict: "source_id,source_ref" }).select("id"));
  return rows.length;
}

// ───────────── Sync paths ─────────────

/** Shoes/bikes with names and distance from the athlete profile. */
export async function syncGear() {
  const athlete = await api<{ shoes?: { id: string; name: string; retired?: boolean }[]; bikes?: { id: string; name: string; retired?: boolean }[] }>("/athlete");
  const gear = [...(athlete.shoes ?? []).map((g) => ({ ...g, kind: "shoes" })), ...(athlete.bikes ?? []).map((g) => ({ ...g, kind: "bike" }))];
  if (gear.length)
    ok(
      await db()
        .from("life_gear")
        .upsert(gear.map((g) => ({ source_id: "strava", source_ref: g.id, kind: g.kind, name: g.name, retired: !!g.retired })), { onConflict: "source_id,source_ref" })
        .select("id"),
    );
  return gear.length;
}

/** Fetch one activity in full (best efforts, description, gear) and upsert it. */
export async function syncActivity(id: number | string) {
  return upsertActivities([await api<StravaActivity>(`/activities/${id}`)]);
}

export async function deleteActivity(id: number | string) {
  ok(await db().from("life_activities").delete().eq("source_id", "strava").eq("source_ref", String(id)).select("id"));
  return 1;
}

/**
 * Page through the activity list after the stored cursor (epoch seconds).
 * Summary data only (1 request per 200 activities), to stay inside Strava's
 * 100 requests / 15 min limit. New activities arrive in full via the webhook.
 */
export async function syncRecent(opts: { since?: number; maxPages?: number } = {}) {
  const src = await getSource("strava");
  const cursor = (src.cursor as { after?: number } | null)?.after;
  const after = opts.since ?? cursor ?? Math.floor(Date.UTC(2026, 0, 1) / 1000);
  let newest = after;
  let total = 0;
  let complete = false;
  for (let page = 1; page <= (opts.maxPages ?? 10); page++) {
    const list = await api<StravaActivity[]>(`/athlete/activities?after=${after}&per_page=200&page=${page}`);
    total += await upsertActivities(list);
    for (const a of list) newest = Math.max(newest, Math.floor(new Date(a.start_date).getTime() / 1000));
    if (list.length < 200) {
      complete = true;
      break;
    }
  }
  // Only advance the cursor once every page after it has been read; otherwise the next run resumes from the same point.
  if (complete) await setCursor("strava", { after: newest });
  return total;
}

// ───────────── Webhook subscription ─────────────

export const webhookCallback = () => `${siteUrl()}/api/webhooks/strava`;

export async function createSubscription() {
  const { data } = await getJson<{ id: number }>(`${API}/push_subscriptions`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: need("STRAVA_CLIENT_ID"), client_secret: need("STRAVA_CLIENT_SECRET"),
      callback_url: webhookCallback(), verify_token: need("STRAVA_WEBHOOK_VERIFY_TOKEN"),
    }),
  });
  return data!.id;
}

export async function listSubscriptions() {
  const q = new URLSearchParams({ client_id: need("STRAVA_CLIENT_ID"), client_secret: need("STRAVA_CLIENT_SECRET") });
  return (await getJson<{ id: number; callback_url: string }[]>(`${API}/push_subscriptions?${q}`)).data ?? [];
}
