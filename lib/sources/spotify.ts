import "server-only";
import { db, exec } from "../db";
import { need, siteUrl } from "../env";
import { getSource, loadTokens, saveTokens, setCursor, type OAuthTokens } from "./common";

/**
 * Spotify Web API, Personal tier. Rules from Spotify's agent guide
 * (developer.spotify.com/personal/documentation/web-api/tutorials/building-with-ai):
 *  - only endpoints in the Personal OpenAPI spec: /me/player/currently-playing, /me/player/recently-played
 *  - the app owner needs Premium; only the owner + up to 5 allowlisted users can use the app (else 403)
 *  - redirect URIs must be https or a loopback IP (127.0.0.1), never "localhost"
 *  - 429 with reason QUOTA_EXCEEDED: stop calling, no automatic retries; other 429s: honour Retry-After
 *  - Spotify content never feeds an AI model (life_sources.ai_allowed = false, migration 005)
 *  - attribute Spotify content with the Spotify logo (Music widget)
 * recently-played only holds the last 50 plays, so it's polled often; Last.fm is the
 * system of record once connected (see syncRecent).
 */

export const SPOTIFY_SCOPES = ["user-read-recently-played", "user-read-currently-playing"];

export function redirectUri() {
  const uri = `${siteUrl()}/api/connect/spotify/callback`;
  if (new URL(uri).hostname === "localhost") {
    throw new Error("Spotify doesn't accept localhost redirect URIs. Set NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000 and open the app there.");
  }
  return uri;
}

export function authorizeUrl(state: string) {
  const u = new URL("https://accounts.spotify.com/authorize");
  u.search = new URLSearchParams({ response_type: "code", client_id: need("SPOTIFY_CLIENT_ID"), scope: SPOTIFY_SCOPES.join(" "), redirect_uri: redirectUri(), state }).toString();
  return u.toString();
}

// ───────────── Errors ─────────────

export class SpotifyError extends Error {
  constructor(public status: number, message: string, public reason?: string) {
    super(message);
  }
}

/** Plain-language cause for each documented failure (shown in Settings → sync runs). */
function explain(status: number, apiMessage: string, reason?: string): string {
  switch (status) {
    case 401:
      return "Spotify sign-in expired or was revoked. Disconnect and connect Spotify again.";
    case 403:
      return "Spotify refused the request (403). Likely causes: the app owner's account isn't Premium, your Spotify account isn't on the app's User Management list, or a scope is missing (reconnect to grant it).";
    case 429:
      return reason === "QUOTA_EXCEEDED"
        ? "Spotify quota exceeded for this developer account. Automatic syncs are paused; use Sync now once the quota resets."
        : "Spotify rate limit hit. Will retry on the next scheduled sync.";
    case 404:
      return "Spotify couldn't find that resource.";
    default:
      return `Spotify ${status}: ${apiMessage || "request failed"}`;
  }
}

// ───────────── Tokens ─────────────

const basic = () => "Basic " + Buffer.from(`${need("SPOTIFY_CLIENT_ID")}:${need("SPOTIFY_CLIENT_SECRET")}`).toString("base64");

type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number; scope?: string };

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    // invalid_grant on refresh = access revoked or the refresh token is dead: re-authorize.
    if (body.error === "invalid_grant") throw new SpotifyError(401, explain(401, ""));
    throw new SpotifyError(res.status, `Spotify token request failed (${res.status}${body.error ? `: ${body.error}` : ""})`);
  }
  return (await res.json()) as TokenResponse;
}

export async function exchangeCode(code: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
  await saveTokens(
    "spotify",
    { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Math.floor(Date.now() / 1000) + t.expires_in },
    { scopes: t.scope?.split(" "), config: {} },
  );
}

async function accessToken(force = false): Promise<string> {
  const t = await loadTokens<OAuthTokens>("spotify");
  if (!t?.refresh_token) throw new SpotifyError(401, "Spotify not connected");
  if (!force && (t.expires_at ?? 0) - 120 > Date.now() / 1000) return t.access_token;
  const r = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token });
  // Spotify may or may not rotate the refresh token.
  await saveTokens("spotify", { access_token: r.access_token, refresh_token: r.refresh_token ?? t.refresh_token, expires_at: Math.floor(Date.now() / 1000) + r.expires_in });
  return r.access_token;
}

// ───────────── Quota pause ─────────────

type SpotifyConfig = { quota_paused_at?: string };

async function setPaused(paused: boolean) {
  const cfg = ((await getSource("spotify")).config ?? {}) as SpotifyConfig;
  const next: SpotifyConfig = { ...cfg };
  if (paused) next.quota_paused_at = new Date().toISOString();
  else delete next.quota_paused_at;
  exec(await db().from("life_sources").update({ config: next }).eq("id", "spotify"));
}

// ───────────── API ─────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * GET a Personal-tier endpoint. Refreshes once on 401, waits out Retry-After on a
 * plain 429 (at most 2 retries, 10 s each), and on QUOTA_EXCEEDED pauses automatic
 * syncs instead of retrying.
 */
async function api<T>(path: string): Promise<T | null> {
  let token = await accessToken();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.spotify.com/v1${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (res.status === 204) return null;
    if (res.ok) return (await res.json()) as T;

    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; reason?: string } };
    const reason = body.error?.reason;
    if (res.status === 401 && attempt === 0) {
      token = await accessToken(true);
      continue;
    }
    if (res.status === 429 && reason === "QUOTA_EXCEEDED") {
      await setPaused(true);
    } else if (res.status === 429 && attempt < 2) {
      const wait = Number(res.headers.get("retry-after") ?? "1");
      if (Number.isFinite(wait) && wait <= 10) {
        await sleep(Math.max(1, wait) * 1000);
        continue;
      }
    }
    throw new SpotifyError(res.status, explain(res.status, body.error?.message ?? "", reason), reason);
  }
}

type Track = {
  name: string;
  uri: string;
  duration_ms: number;
  artists: { name: string }[];
  album: { name: string; images?: { url: string; width: number | null }[] };
  external_urls?: { spotify?: string };
};

export type NowPlaying = { playing: boolean; track: string; artist: string; album: string; art?: string; url?: string; progress_ms?: number; duration_ms: number };

// Short cache so dashboard renders don't spend quota (Spotify asks apps to cache).
let npCache: { at: number; value: NowPlaying | null } | null = null;

/** What's playing right now, or null. Never throws (widgets call it on render). */
export async function nowPlaying(): Promise<NowPlaying | null> {
  if (npCache && Date.now() - npCache.at < 30_000) return npCache.value;
  let value: NowPlaying | null = null;
  try {
    const src = await getSource("spotify");
    if (src.status !== "connected" || (src.config as SpotifyConfig | null)?.quota_paused_at) return null;
    const data = await api<{ is_playing: boolean; progress_ms: number; item: Track | null }>("/me/player/currently-playing");
    // item is a podcast episode (no album) or null when nothing is playing.
    if (data?.item?.album) {
      const t = data.item;
      const images = t.album.images ?? [];
      value = {
        playing: data.is_playing,
        track: t.name,
        artist: t.artists.map((a) => a.name).join(", "),
        album: t.album.name,
        art: images.slice().sort((a, b) => (a.width ?? 0) - (b.width ?? 0)).find((i) => (i.width ?? 0) >= 128)?.url ?? images[0]?.url,
        url: t.external_urls?.spotify,
        progress_ms: data.progress_ms,
        duration_ms: t.duration_ms,
      };
    }
  } catch {
    value = null;
  }
  npCache = { at: Date.now(), value };
  return value;
}

/**
 * Store recently-played tracks (only what the dashboard needs: track, artist, album, time).
 * Skipped while Last.fm is connected: it records every play, and Spotify's end-time
 * timestamps would duplicate them. Automatic runs stop while the quota is paused;
 * a manual "Sync now" clears the pause and tries again.
 */
export async function syncRecent(opts: { manual?: boolean } = {}) {
  const lastfm = await getSource("lastfm");
  if (lastfm.status === "connected") return 0;
  const src = await getSource("spotify");
  if ((src.config as SpotifyConfig | null)?.quota_paused_at) {
    if (!opts.manual) throw new SpotifyError(429, explain(429, "", "QUOTA_EXCEEDED"), "QUOTA_EXCEEDED");
    await setPaused(false);
  }
  const after = (src.cursor as { after?: number } | null)?.after;
  const data = await api<{ items: { played_at: string; track: Track }[] }>(`/me/player/recently-played?limit=50${after ? `&after=${after}` : ""}`);
  const items = data?.items ?? [];
  if (items.length)
    exec(
      await db()
        .from("life_listens")
        .upsert(
          items.map((i) => ({
            played_at: i.played_at,
            track: i.track.name,
            artist: i.track.artists[0]?.name ?? "Unknown",
            album: i.track.album.name,
            ms_played: i.track.duration_ms,
            source_id: "spotify",
            spotify_uri: i.track.uri,
          })),
          { onConflict: "played_at,track,artist", ignoreDuplicates: true },
        ),
    );
  const newest = Math.max(after ?? 0, ...items.map((i) => new Date(i.played_at).getTime()));
  if (newest) await setCursor("spotify", { after: newest });
  return items.length;
}
