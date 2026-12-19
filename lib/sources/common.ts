import "server-only";
import { cookies } from "next/headers";
import { db, ok } from "../db";
import { decryptJson, encryptJson, randomToken, safeEqual } from "../crypto";

export type SourceId = "strava" | "spotify" | "lastfm" | "letterboxd";

export type OAuthTokens = { access_token: string; refresh_token?: string; expires_at?: number; [k: string]: unknown };

export async function getSource(id: string) {
  return ok(await db().from("life_sources").select("*").eq("id", id).single());
}

export async function saveTokens(id: string, tokens: OAuthTokens, extra: { scopes?: string[]; config?: Record<string, unknown> } = {}) {
  ok(
    await db()
      .from("life_sources")
      .update({
        status: "connected",
        tokens_enc: encryptJson(tokens),
        token_expires_at: tokens.expires_at ? new Date(tokens.expires_at * 1000).toISOString() : null,
        ...(extra.scopes ? { scopes: extra.scopes } : {}),
        ...(extra.config ? { config: extra.config } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("id")
      .single(),
  );
}

export async function loadTokens<T extends OAuthTokens = OAuthTokens>(id: string): Promise<T | null> {
  const s = await getSource(id);
  return s.tokens_enc ? decryptJson<T>(s.tokens_enc) : null;
}

export async function disconnect(id: string) {
  ok(await db().from("life_sources").update({ status: "disconnected", tokens_enc: null, token_expires_at: null, cursor: null }).eq("id", id).select("id").single());
}

export async function setCursor(id: string, cursor: unknown) {
  ok(await db().from("life_sources").update({ cursor, last_synced_at: new Date().toISOString() }).eq("id", id).select("id").single());
}

/** Run a sync and record it in life_sync_runs; marks the source errored on failure. */
export async function withSyncRun(source_id: string, kind: "pull" | "webhook" | "backfill" | "manual", fn: () => Promise<number>) {
  const run = ok(await db().from("life_sync_runs").insert({ source_id, kind }).select("id").single());
  try {
    const rows = await fn();
    await db().from("life_sync_runs").update({ finished_at: new Date().toISOString(), ok: true, rows_upserted: rows }).eq("id", run.id);
    await db().from("life_sources").update({ last_synced_at: new Date().toISOString(), status: "connected" }).eq("id", source_id).neq("status", "disconnected");
    return { ok: true as const, rows };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await db().from("life_sync_runs").update({ finished_at: new Date().toISOString(), ok: false, error: error.slice(0, 2000) }).eq("id", run.id);
    await db().from("life_sources").update({ status: "error" }).eq("id", source_id).neq("status", "disconnected");
    return { ok: false as const, error };
  }
}

// ───────────── OAuth `state` for connect flows (cookie-bound, 10 min) ─────────────

const stateCookie = (p: string) => `life_oauth_state_${p}`;

export async function newState(provider: string): Promise<string> {
  const state = randomToken(24);
  (await cookies()).set(stateCookie(provider), state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/" });
  return state;
}

export async function checkState(provider: string, given: string | null): Promise<boolean> {
  const store = await cookies();
  const expected = store.get(stateCookie(provider))?.value;
  store.delete(stateCookie(provider));
  return !!expected && !!given && safeEqual(expected, given);
}

/** fetch with timeout + JSON + readable errors. */
export async function getJson<T>(url: string, init: RequestInit = {}): Promise<{ status: number; data: T | null }> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (res.status === 204) return { status: 204, data: null };
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return { status: res.status, data: (await res.json()) as T };
}
