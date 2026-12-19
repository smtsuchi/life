"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createApiKey, requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { authClient } from "@/lib/supabase/server";
import { checkHabit, logCheckin, logEntry, logMeal, logWin } from "@/lib/capture";
import { captureText } from "@/lib/capture/freetext";
import { parseMeal } from "@/lib/ai/parse";
import { DEFAULT_TARGETS, type Targets } from "@/lib/capture/today";
import { disconnect, withSyncRun } from "@/lib/sources/common";
import { syncSource } from "@/lib/sources/registry";
import * as lastfm from "@/lib/sources/lastfm";
import * as letterboxd from "@/lib/sources/letterboxd";
import * as strava from "@/lib/sources/strava";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => (f.get(k) == null || f.get(k) === "" ? undefined : Number(f.get(k)));

export type ActionResult = { ok: boolean; message: string; secret?: string } | null;

// ───────────── Capture ─────────────

export async function logAnything(_prev: ActionResult, f: FormData): Promise<ActionResult> {
  await requireOwner();
  const text = str(f, "text");
  if (!text) return { ok: false, message: "Type something first." };
  try {
    const r = await captureText(text, "web");
    refresh();
    if (!r.saved.length) return { ok: false, message: r.failed[0]?.error ?? "Nothing to log in that." };
    return { ok: true, message: `Logged: ${r.saved.map((s) => s.summary).join(" · ")}${r.failed.length ? ` (${r.failed.length} failed)` : ""}` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Failed" };
  }
}

export async function logMealText(_prev: ActionResult, f: FormData): Promise<ActionResult> {
  await requireOwner();
  const text = str(f, "text");
  if (!text) return { ok: false, message: "Describe the meal." };
  try {
    const parsed = await parseMeal(text);
    const { meal } = await logMeal(parsed, { channel: "web", parse_model: parsed.parse_model });
    refresh();
    return { ok: true, message: `${meal.meal_type}: ${Math.round(meal.kcal)} kcal · ${Math.round(meal.protein_g)}g protein` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Failed" };
  }
}

export async function deleteMeal(f: FormData) {
  await requireOwner();
  await db().from("life_meals").delete().eq("id", Number(f.get("id")));
  refresh();
}

export async function checkin(f: FormData) {
  await requireOwner();
  await logCheckin(
    { mood: num(f, "mood")!, energy: num(f, "energy"), stress: num(f, "stress"), note: str(f, "note") || undefined, gratitude: str(f, "gratitude") || undefined },
    "web",
  );
  refresh();
}

export async function toggleHabit(f: FormData) {
  await requireOwner();
  await checkHabit({ habit: str(f, "habit"), done: f.get("done") === "true", create: false });
  refresh();
}

export async function addHabit(f: FormData) {
  await requireOwner();
  const name = str(f, "name");
  if (name) await db().from("life_habits").insert({ name: name.slice(0, 80), emoji: str(f, "emoji") || null });
  refresh();
}

export async function archiveHabit(f: FormData) {
  await requireOwner();
  await db().from("life_habits").update({ active: false }).eq("id", Number(f.get("id")));
  refresh();
}

const BUMPS = { water: 1, caffeine: 95, alcohol: 1 } as const;
export async function bump(f: FormData) {
  await requireOwner();
  const kind = str(f, "kind") as keyof typeof BUMPS;
  if (kind in BUMPS) await logEntry({ kind, value: BUMPS[kind] }, "web");
  refresh();
}

export async function addWin(f: FormData) {
  await requireOwner();
  const title = str(f, "title");
  if (title) await logWin({ title, area: (str(f, "area") || "life") as "life" });
  refresh();
}

export async function signOut() {
  const sb = await authClient();
  await sb.auth.signOut();
  redirect("/login");
}

// ───────────── Settings ─────────────

export async function createKey(_prev: ActionResult, f: FormData): Promise<ActionResult> {
  await requireOwner();
  const name = str(f, "name") || "Unnamed key";
  const scopes = f.getAll("scopes").map(String).filter((s) => ["ingest", "read", "mcp", "*"].includes(s));
  const key = await createApiKey(name, scopes.length ? scopes : ["ingest", "read"]);
  refresh();
  return { ok: true, message: `Created "${name}". Copy it now; it won't be shown again.`, secret: key };
}

export async function revokeKey(f: FormData) {
  await requireOwner();
  await db().from("life_api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", Number(f.get("id")));
  refresh();
}

export async function revokeClient(f: FormData) {
  await requireOwner();
  await db().from("life_oauth_tokens").update({ revoked_at: new Date().toISOString() }).eq("client_id", str(f, "client_id")).is("revoked_at", null);
  refresh();
}

export async function connectLastfm(_prev: ActionResult): Promise<ActionResult> {
  await requireOwner();
  try {
    await lastfm.connect();
    void syncSource("lastfm", "backfill");
    refresh();
    return { ok: true, message: "Last.fm connected. Backfilling 2026 scrobbles…" };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Failed" };
  }
}

export async function connectLetterboxd(_prev: ActionResult, f: FormData): Promise<ActionResult> {
  await requireOwner();
  try {
    await letterboxd.connect(str(f, "username"));
    const r = await syncSource("letterboxd", "backfill");
    refresh();
    return r.ok
      ? { ok: true, message: `Letterboxd connected: ${r.rows} recent diary entries. Import diary.csv for older ones.` }
      : { ok: false, message: r.error };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Failed" };
  }
}

export async function importLetterboxd(_prev: ActionResult, f: FormData): Promise<ActionResult> {
  await requireOwner();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return { ok: false, message: "Choose diary.csv from your Letterboxd export." };
  if (file.size > 10_000_000) return { ok: false, message: "That file is over 10 MB." };
  try {
    const r = await withSyncRun("letterboxd", "backfill", async () => (await letterboxd.importDiaryCsv(await file.text())).rows);
    refresh();
    return r.ok ? { ok: true, message: `Imported ${r.rows} diary entries (existing ones kept).` } : { ok: false, message: r.error };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Failed" };
  }
}

export async function disconnectSource(f: FormData) {
  await requireOwner();
  await disconnect(str(f, "id"));
  refresh();
}

export async function syncNow(_prev: ActionResult, f: FormData): Promise<ActionResult> {
  await requireOwner();
  const id = str(f, "id");
  const r = await syncSource(id, "manual");
  refresh();
  return r.ok ? { ok: true, message: `${id}: ${r.rows} rows` } : { ok: false, message: `${id}: ${r.error}` };
}

export async function stravaWebhook(_prev: ActionResult): Promise<ActionResult> {
  await requireOwner();
  try {
    const existing = await strava.listSubscriptions();
    if (existing.some((s) => s.callback_url === strava.webhookCallback())) return { ok: true, message: "Webhook already subscribed." };
    const id = await strava.createSubscription();
    return { ok: true, message: `Webhook subscription ${id} created.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Failed" };
  }
}

export async function saveTargets(f: FormData) {
  await requireOwner();
  const t: Partial<Targets> = {};
  for (const k of Object.keys(DEFAULT_TARGETS) as (keyof Targets)[]) {
    const v = num(f, k);
    if (v != null && Number.isFinite(v) && v >= 0) t[k] = v;
  }
  await db().from("life_meta").upsert({ key: "targets", value: { ...DEFAULT_TARGETS, ...t }, updated_at: new Date().toISOString() });
  refresh();
}
