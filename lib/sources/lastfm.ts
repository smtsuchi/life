import "server-only";
import { db, ok } from "../db";
import { getJson, getSource, setCursor } from "./common";

/**
 * Last.fm: the system of record for listening (connect Spotify scrobbling in
 * last.fm settings). No OAuth needed to read a public profile, just an API key
 * and the username. https://www.last.fm/api/show/user.getRecentTracks
 */

type LfmTrack = {
  name: string;
  artist: { "#text": string };
  album: { "#text": string };
  date?: { uts: string };
  "@attr"?: { nowplaying?: string };
};
type LfmPage = { recenttracks: { track: LfmTrack[] | LfmTrack; "@attr": { page: string; totalPages: string; total: string } } };

function config() {
  const key = process.env.LASTFM_API_KEY;
  const user = process.env.LASTFM_USERNAME;
  if (!key || !user) throw new Error("Set LASTFM_API_KEY and LASTFM_USERNAME");
  return { key, user };
}

export async function connect() {
  const { key, user } = config();
  // Validate credentials with a 1-track request.
  await getJson(`https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&user=${encodeURIComponent(user)}&api_key=${key}&format=json&limit=1`);
  ok(await db().from("life_sources").update({ status: "connected", config: { username: user } }).eq("id", "lastfm").select("id").single());
}

/**
 * Pull scrobbles newer than the cursor, oldest page first, so the cursor can
 * advance after each page. A big backfill continues on the next run.
 */
export async function syncRecent(opts: { from?: number; maxPages?: number } = {}) {
  const { key, user } = config();
  const src = await getSource("lastfm");
  const from = opts.from ?? (src.cursor as { from?: number } | null)?.from ?? Math.floor(Date.UTC(2026, 0, 1) / 1000);
  const url = (page: number) =>
    `https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&user=${encodeURIComponent(user)}&api_key=${key}&format=json&limit=200&from=${from + 1}&page=${page}`;

  // Last.fm returns newest first; find the last page and walk backwards (oldest first).
  const first = (await getJson<LfmPage>(url(1))).data!;
  let page = Number(first.recenttracks["@attr"].totalPages) || 1;
  let total = 0;
  let cursor = from;
  for (let i = 0; i < (opts.maxPages ?? 15) && page >= 1; i++, page--) {
    const body = page === 1 ? first : (await getJson<LfmPage>(url(page))).data!;
    const tracks = ([] as LfmTrack[]).concat(body.recenttracks.track ?? []).filter((t) => t.date?.uts && !t["@attr"]?.nowplaying);
    if (tracks.length) {
      ok(
        await db()
          .from("life_listens")
          .upsert(
            tracks.map((t) => ({
              played_at: new Date(Number(t.date!.uts) * 1000).toISOString(),
              track: t.name, artist: t.artist["#text"] || "Unknown", album: t.album["#text"] || null, source_id: "lastfm",
            })),
            { onConflict: "played_at,track,artist", ignoreDuplicates: true },
          )
          .select("id"),
      );
      total += tracks.length;
      cursor = Math.max(cursor, ...tracks.map((t) => Number(t.date!.uts)));
      await setCursor("lastfm", { from: cursor });
    }
  }
  return total;
}
