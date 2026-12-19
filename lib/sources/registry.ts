import "server-only";
import * as strava from "./strava";
import * as spotify from "./spotify";
import * as lastfm from "./lastfm";
import * as letterboxd from "./letterboxd";
import { getSource, withSyncRun } from "./common";

/** Pull-sync entry points, keyed by source id. Each returns rows upserted. */
type SyncKind = "pull" | "manual" | "backfill";

export const PULL: Record<string, (kind: SyncKind) => Promise<number>> = {
  strava: () => strava.syncRecent({ maxPages: 3 }),
  // A manual "Sync now" is the only thing that lifts a Spotify quota pause.
  spotify: (kind) => spotify.syncRecent({ manual: kind === "manual" }),
  lastfm: () => lastfm.syncRecent({ maxPages: 10 }),
  letterboxd: () => letterboxd.syncRecent(),
};

/** Sync one source if it's connected; records a life_sync_runs row. */
export async function syncSource(id: string, kind: SyncKind = "pull") {
  const fn = PULL[id];
  if (!fn) return { ok: false as const, error: "unknown source" };
  const src = await getSource(id);
  if (src.status === "disconnected") return { ok: false as const, error: "not connected" };
  return withSyncRun(id, kind, () => fn(kind));
}

export async function syncAll(kind: "pull" | "manual" = "pull") {
  const out: Record<string, unknown> = {};
  for (const id of Object.keys(PULL)) out[id] = await syncSource(id, kind);
  return out;
}
