import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "./db";
import { randomToken, safeEqual, sha256 } from "./crypto";
import { HttpError } from "./http";
import { authClient } from "./supabase/server";

export type Owner = { id: string; email: string };

/** True when this Supabase user is the dashboard's owner (LIFE_OWNER_EMAIL, if set). */
export function isOwner(email: string | undefined): boolean {
  const owner = process.env.LIFE_OWNER_EMAIL?.toLowerCase();
  return !!email && (!owner || email.toLowerCase() === owner);
}

/**
 * Current signed-in owner, or null; deduped per request. getClaims verifies the session JWT's
 * signature against the project's published (ES256) keys, so it doesn't need a round trip to
 * Supabase Auth on every page the way getUser does.
 */
export const currentOwner = cache(async (): Promise<Owner | null> => {
  const sb = await authClient();
  const { data } = await sb.auth.getClaims();
  const c = data?.claims;
  const email = typeof c?.email === "string" ? c.email : undefined;
  return c?.sub && isOwner(email) ? { id: c.sub, email: email! } : null;
});

/** Data Access Layer guard for pages and server actions. */
export async function requireOwner(next?: string): Promise<Owner> {
  const o = await currentOwner();
  if (!o) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return o;
}

// ───────────── Ingest API keys (Bearer) ─────────────

const bearer = (req: Request): string | null => {
  const h = req.headers.get("authorization") || "";
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : null;
};

/** Create an ingest key. Returns the plaintext once; only its hash is stored. */
export async function createApiKey(name: string, scopes: string[] = ["*"]) {
  const key = `life_${randomToken(24)}`;
  const { error } = await db()
    .from("life_api_keys")
    .insert({ name: name.slice(0, 80), key_hash: sha256(key), key_prefix: key.slice(0, 13), scopes });
  if (error) throw new Error(error.message);
  return key;
}

/** Authenticate a request by ingest key and check it carries `scope` (or '*'). */
export async function requireApiKey(req: Request, scope: string): Promise<{ id: number; name: string }> {
  const key = bearer(req);
  if (!key) throw new HttpError(401, "missing_bearer_token");
  const { data } = await db()
    .from("life_api_keys")
    .select("id,name,scopes,revoked_at,expires_at")
    .eq("key_hash", sha256(key))
    .maybeSingle();
  if (!data || data.revoked_at || (data.expires_at && new Date(data.expires_at) < new Date()))
    throw new HttpError(401, "invalid_api_key");
  const scopes: string[] = data.scopes ?? [];
  if (!scopes.includes("*") && !scopes.includes(scope)) throw new HttpError(403, "insufficient_scope");
  void db().from("life_api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", data.id).then();
  return { id: data.id, name: data.name };
}

/** Cron / scheduler calls: Authorization: Bearer $CRON_SECRET */
export function requireCron(req: Request): void {
  const secret = process.env.CRON_SECRET;
  const given = bearer(req);
  if (!secret || !given || !safeEqual(given, secret)) throw new HttpError(401, "unauthorized");
}
