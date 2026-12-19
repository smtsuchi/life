import "server-only";
import { db, ok } from "../db";
import { need, siteUrl } from "../env";
import { getJson, getSource, loadTokens, saveTokens, setCursor, type OAuthTokens } from "./common";

/**
 * Spotify Web API (Personal tier: app owner needs Premium, 5 users max).
 * recently-played only returns the last 50 plays, so it's polled often, and
 * Last.fm is the system of record once connected (see sync() below).
 * Spotify only accepts https or loopback-IP (127.0.0.1) redirect URIs.
 */

export const SPOTIFY_SCOPES = ["user-read-recently-played", "user-read-currently-playing", "user-top-read"];
export const redirectUri = () => `${siteUrl()}/api/connect/spotify/callback`;

export function authorizeUrl(state: string) {
  const u = new URL("https://accounts.spotify.com/authorize");
  u.search = new URLSearchParams({ response_type: "code", client_id: need("SPOTIFY_CLIENT_ID"), scope: SPOTIFY_SCOPES.join(" "), redirect_uri: redirectUri(), state }).toString();
  return u.toString();
}

const basic = () => "Basic " + Buffer.from(`${need("SPOTIFY_CLIENT_ID")}:${need("SPOTIFY_CLIENT_SECRET")}`).toString("base64");

async function tokenRequest(params: Record<string, string>) {
  const { data } = await getJson<{ access_token: string; refresh_token?: string; expires_in: number; scope?: string }>("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  return data!;
}

export async function exchangeCode(code: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
  await saveTokens("spotify", { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Math.floor(Date.now() / 1000) + t.expires_in }, { scopes: t.scope?.split(" ") });
}

async function accessToken(): Promise<string> {
  const t = await loadTokens<OAuthTokens>("spotify");
  if (!t?.refresh_token) throw new Error("Spotify not connected");
  if ((t.expires_at ?? 0) - 120 > Date.now() / 1000) return t.access_token;
  const r = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token });
  // Spotify may or may not rotate the refresh token.
  await saveTokens("spotify", { access_token: r.access_token, refresh_token: r.refresh_token ?? t.refresh_token, expires_at: Math.floor(Date.now() / 1000) + r.expires_in });
  return r.access_token;
}

const api = async <T,>(path: string) => getJson<T>(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });

type Track = { name: string; uri: string; duration_ms: number; artists: { name: string }[]; album: { name: string; images?: { url: string; width: number }[] }; external_urls?: { spotify?: string } };

export type NowPlaying = { playing: boolean; track: string; artist: string; album: string; art?: string; url?: string; progress_ms?: number; duration_ms: number };

/** What's playing right now, or null. Never throws (widgets call it on render). */
export async function nowPlaying(): Promise<NowPlaying | null> {
  try {
    const src = await getSource("spotify");
    if (src.status !== "connected") return null;
    const { data } = await api<{ is_playing: boolean; progress_ms: number; item: Track | null }>("/me/player/currently-playing");
    if (!data?.item) return null;
    const t = data.item;
    return {
      playing: data.is_playing, track: t.name, artist: t.artists.map((a) => a.name).join(", "), album: t.album.name,
      art: t.album.images?.sort((a, b) => a.width - b.width).find((i) => i.width >= 128)?.url, url: t.external_urls?.spotify,
      progress_ms: data.progress_ms, duration_ms: t.duration_ms,
    };
  } catch {
    return null;
  }
}

/**
 * Store recently-played tracks. Skipped while Last.fm is connected: Last.fm records
 * every play with start timestamps, and Spotify's end-time timestamps would duplicate them.
 */
export async function syncRecent() {
  const lastfm = await getSource("lastfm");
  if (lastfm.status === "connected") return 0;
  const src = await getSource("spotify");
  const after = (src.cursor as { after?: number } | null)?.after;
  const { data } = await api<{ items: { played_at: string; track: Track }[]; cursors?: { after?: string } }>(
    `/me/player/recently-played?limit=50${after ? `&after=${after}` : ""}`,
  );
  const items = data?.items ?? [];
  if (items.length)
    ok(
      await db()
        .from("life_listens")
        .upsert(
          items.map((i) => ({
            played_at: i.played_at, track: i.track.name, artist: i.track.artists[0]?.name ?? "Unknown", album: i.track.album.name,
            ms_played: i.track.duration_ms, source_id: "spotify", spotify_uri: i.track.uri,
          })),
          { onConflict: "played_at,track,artist", ignoreDuplicates: true },
        )
        .select("id"),
    );
  const newest = Math.max(after ?? 0, ...items.map((i) => new Date(i.played_at).getTime()));
  if (newest) await setCursor("spotify", { after: newest });
  return items.length;
}

export async function topItems(kind: "artists" | "tracks", range: "short_term" | "medium_term" | "long_term" = "short_term", limit = 10) {
  const { data } = await api<{ items: (Track & { images?: { url: string }[]; genres?: string[] })[] }>(`/me/top/${kind}?time_range=${range}&limit=${limit}`);
  return data?.items ?? [];
}
