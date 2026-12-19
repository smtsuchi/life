import "server-only";
import { createHash } from "node:crypto";
import { db } from "../db";
import { randomToken, sha256 } from "../crypto";
import { siteUrl } from "../env";

/**
 * Minimal OAuth 2.1 authorization server for exactly one user (the owner), so
 * the Claude app can add /api/mcp as a custom connector.
 *  - Authorization code + PKCE (S256 only), public clients (no client secret)
 *  - Clients identify via a Client ID Metadata Document (https URL as client_id,
 *    2026 MCP spec) or Dynamic Client Registration (older clients)
 *  - Opaque tokens, stored as sha256 hashes; refresh tokens rotate
 */

export const SCOPE = "mcp";
const CODE_TTL_S = 600;
const ACCESS_TTL_S = 3600;
const REFRESH_TTL_S = 90 * 86400;

export class OAuthError extends Error {
  constructor(public code: string, public description: string, public status = 400) {
    super(description);
  }
}

export function authServerMetadata() {
  const iss = siteUrl();
  return {
    issuer: iss,
    authorization_endpoint: `${iss}/oauth/authorize`,
    token_endpoint: `${iss}/oauth/token`,
    registration_endpoint: `${iss}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
    client_id_metadata_document_supported: true,
  };
}

// ───────────── Clients ─────────────

function validRedirect(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    // Loopback redirects for desktop/CLI clients
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

/** RFC 7591 Dynamic Client Registration (public clients only). */
export async function registerClient(body: unknown) {
  const b = (body ?? {}) as { redirect_uris?: unknown; client_name?: unknown };
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : [];
  if (!uris.length || uris.length > 10 || !uris.every(validRedirect))
    throw new OAuthError("invalid_redirect_uri", "redirect_uris must be https (or loopback http) URLs");
  const client_id = `dcr_${randomToken(16)}`;
  const client_name = typeof b.client_name === "string" ? b.client_name.slice(0, 100) : null;
  const { error } = await db().from("life_oauth_clients").insert({ client_id, client_name, redirect_uris: uris });
  if (error) throw new OAuthError("server_error", error.message, 500);
  return {
    client_id, client_name, redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none",
    client_id_issued_at: Math.floor(Date.now() / 1000),
  };
}

function isPublicHost(host: string): boolean {
  return !(/^(localhost|.*\.local|.*\.internal)$/i.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":") || host.startsWith("["));
}

export type Client = { client_id: string; name: string; host: string };

/** Resolve a client and check redirect_uri is registered for it. */
export async function resolveClient(client_id: string, redirect_uri: string): Promise<Client> {
  if (/^https:\/\//.test(client_id)) {
    // Client ID Metadata Document: fetch and check it describes itself.
    const url = new URL(client_id);
    if (!isPublicHost(url.hostname)) throw new OAuthError("invalid_client", "client_id host not allowed");
    const res = await fetch(url, { headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (!res?.ok) throw new OAuthError("invalid_client", "could not fetch client metadata");
    const text = await res.text();
    if (text.length > 20_000) throw new OAuthError("invalid_client", "client metadata too large");
    let doc: { client_id?: string; client_name?: string; redirect_uris?: string[] };
    try {
      doc = JSON.parse(text);
    } catch {
      throw new OAuthError("invalid_client", "client metadata is not JSON");
    }
    if (doc.client_id !== client_id) throw new OAuthError("invalid_client", "client metadata client_id mismatch");
    if (!doc.redirect_uris?.includes(redirect_uri)) throw new OAuthError("invalid_request", "redirect_uri not registered for client");
    return { client_id, name: doc.client_name || url.hostname, host: url.hostname };
  }
  const { data } = await db().from("life_oauth_clients").select("client_id,client_name,redirect_uris").eq("client_id", client_id).maybeSingle();
  if (!data) throw new OAuthError("invalid_client", "unknown client_id");
  if (!data.redirect_uris.includes(redirect_uri)) throw new OAuthError("invalid_request", "redirect_uri not registered for client");
  return { client_id, name: data.client_name || "Unnamed client", host: new URL(redirect_uri).hostname };
}

// ───────────── Authorize ─────────────

export type AuthorizeRequest = {
  client: Client;
  redirect_uri: string;
  state: string | null;
  code_challenge: string;
  scope: string;
  resource: string | null;
};

/** Validate /oauth/authorize query params. Errors before redirect_uri is trusted are shown, not redirected. */
export async function parseAuthorize(q: Record<string, string | undefined>): Promise<AuthorizeRequest> {
  const { client_id, redirect_uri, response_type, code_challenge, code_challenge_method, state, scope, resource } = q;
  if (!client_id || !redirect_uri) throw new OAuthError("invalid_request", "client_id and redirect_uri are required");
  const client = await resolveClient(client_id, redirect_uri);
  if (response_type !== "code") throw new OAuthError("unsupported_response_type", "response_type must be code");
  if (!code_challenge || code_challenge_method !== "S256") throw new OAuthError("invalid_request", "PKCE with S256 is required");
  if (scope && !scope.split(" ").every((s) => s === SCOPE)) throw new OAuthError("invalid_scope", `only "${SCOPE}" is supported`);
  return { client, redirect_uri, state: state ?? null, code_challenge, scope: SCOPE, resource: resource ?? null };
}

/** Owner approved: mint a single-use code and return the redirect URL. */
export async function approve(a: AuthorizeRequest): Promise<string> {
  const code = randomToken(32);
  const { error } = await db().from("life_oauth_codes").insert({
    code_hash: sha256(code), client_id: a.client.client_id, redirect_uri: a.redirect_uri, code_challenge: a.code_challenge,
    scope: a.scope, resource: a.resource, expires_at: new Date(Date.now() + CODE_TTL_S * 1000).toISOString(),
  });
  if (error) throw new OAuthError("server_error", error.message, 500);
  const u = new URL(a.redirect_uri);
  u.searchParams.set("code", code);
  if (a.state) u.searchParams.set("state", a.state);
  u.searchParams.set("iss", siteUrl());
  return u.toString();
}

export function denyRedirect(a: AuthorizeRequest): string {
  const u = new URL(a.redirect_uri);
  u.searchParams.set("error", "access_denied");
  if (a.state) u.searchParams.set("state", a.state);
  return u.toString();
}

// ───────────── Token ─────────────

async function issueTokens(client_id: string, scope: string) {
  const access = `lat_${randomToken(32)}`;
  const refresh = `lrt_${randomToken(32)}`;
  const now = Date.now();
  const { error } = await db().from("life_oauth_tokens").insert([
    { token_hash: sha256(access), kind: "access", client_id, scope, expires_at: new Date(now + ACCESS_TTL_S * 1000).toISOString() },
    { token_hash: sha256(refresh), kind: "refresh", client_id, scope, expires_at: new Date(now + REFRESH_TTL_S * 1000).toISOString() },
  ]);
  if (error) throw new OAuthError("server_error", error.message, 500);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope };
}

const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export async function token(form: URLSearchParams) {
  const grant = form.get("grant_type");
  const client_id = form.get("client_id") || "";
  if (!client_id) throw new OAuthError("invalid_client", "client_id is required", 401);

  if (grant === "authorization_code") {
    const code = form.get("code") || "";
    const verifier = form.get("code_verifier") || "";
    const { data: row } = await db().from("life_oauth_codes").select("*").eq("code_hash", sha256(code)).maybeSingle();
    if (!row || row.used_at || new Date(row.expires_at) < new Date()) throw new OAuthError("invalid_grant", "code is invalid or expired");
    // Single use: mark used before checking the rest, so a replay never succeeds.
    await db().from("life_oauth_codes").update({ used_at: new Date().toISOString() }).eq("code_hash", row.code_hash);
    if (row.client_id !== client_id) throw new OAuthError("invalid_grant", "code was issued to another client");
    if (row.redirect_uri !== form.get("redirect_uri")) throw new OAuthError("invalid_grant", "redirect_uri mismatch");
    if (!verifier || s256(verifier) !== row.code_challenge) throw new OAuthError("invalid_grant", "PKCE verification failed");
    return issueTokens(client_id, row.scope);
  }

  if (grant === "refresh_token") {
    const rt = form.get("refresh_token") || "";
    const { data: row } = await db().from("life_oauth_tokens").select("*").eq("token_hash", sha256(rt)).eq("kind", "refresh").maybeSingle();
    if (!row || row.revoked_at || new Date(row.expires_at) < new Date() || row.client_id !== client_id)
      throw new OAuthError("invalid_grant", "refresh token is invalid or expired");
    await db().from("life_oauth_tokens").update({ revoked_at: new Date().toISOString() }).eq("token_hash", row.token_hash);
    return issueTokens(client_id, row.scope);
  }

  throw new OAuthError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
}

// ───────────── Verify (resource server side) ─────────────

export type VerifiedToken = { token: string; clientId: string; scopes: string[]; expiresAt?: number };

/** Accepts OAuth access tokens, or ingest API keys with the mcp (or *) scope for header-capable clients. */
export async function verifyBearer(token: string | undefined): Promise<VerifiedToken | undefined> {
  if (!token) return undefined;
  const hash = sha256(token);
  if (token.startsWith("lat_")) {
    const { data } = await db().from("life_oauth_tokens").select("client_id,scope,expires_at,revoked_at").eq("token_hash", hash).eq("kind", "access").maybeSingle();
    if (!data || data.revoked_at || new Date(data.expires_at) < new Date()) return undefined;
    void db().from("life_oauth_tokens").update({ last_used_at: new Date().toISOString() }).eq("token_hash", hash).then();
    return { token, clientId: data.client_id, scopes: data.scope.split(" "), expiresAt: Math.floor(new Date(data.expires_at).getTime() / 1000) };
  }
  if (token.startsWith("life_")) {
    const { data } = await db().from("life_api_keys").select("id,name,scopes,revoked_at,expires_at").eq("key_hash", hash).maybeSingle();
    if (!data || data.revoked_at || (data.expires_at && new Date(data.expires_at) < new Date())) return undefined;
    if (!data.scopes.includes("*") && !data.scopes.includes(SCOPE)) return undefined;
    return { token, clientId: `apikey:${data.name}`, scopes: [SCOPE] };
  }
  return undefined;
}
