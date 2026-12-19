import "server-only";
import { db, exec, ok } from "../db";
import { getSource } from "./common";

/**
 * Letterboxd film diary. The official API isn't open to personal projects, so:
 *  - new entries come from the public RSS feed (letterboxd.com/<user>/rss/, latest ~50 items)
 *  - history comes from a one-time diary.csv import (Settings → Data → Export on Letterboxd)
 *
 * Each diary entry (a watch, including rewatches) is one life_media row. source_ref is
 * `${watched_date}|${title}|${year}` so the same watch from RSS and from the CSV dedupes.
 */

const USERNAME = /^[A-Za-z0-9_]{1,40}$/;

type Row = {
  kind: "movie" | "show";
  title: string;
  year: number | null;
  status: "done";
  started_on: string;
  finished_on: string;
  rating: number | null;
  rewatch: boolean;
  liked?: boolean | null;
  url: string | null;
  image_url?: string | null;
  external_ids?: Record<string, string>;
  notes: string | null;
  source_id: "letterboxd";
  source_ref: string;
};

const ref = (date: string, title: string, year: number | null) =>
  `${date}|${title.normalize("NFKC").trim().toLowerCase()}|${year ?? ""}`;

/** Letterboxd rates 0.5–5 stars; we store 1–10. */
const toRating = (stars: string | undefined) => {
  const n = Number(stars);
  return stars && Number.isFinite(n) && n > 0 ? Math.min(10, Math.max(1, Math.round(n * 2))) : null;
};

// ───────────── RSS ─────────────

const decode = (s: string) =>
  s
    .trim()
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();

function tag(xml: string, name: string): string | undefined {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : undefined;
}

const feedUrl = (user: string) => `https://letterboxd.com/${encodeURIComponent(user)}/rss/`;

async function fetchFeed(user: string): Promise<string> {
  const res = await fetch(feedUrl(user), {
    headers: { "User-Agent": "life-dashboard/0.1 (personal RSS reader)", Accept: "application/rss+xml, application/xml" },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (res.status === 404) throw new Error(`No Letterboxd user "${user}"`);
  if (!res.ok) throw new Error(`Letterboxd RSS returned ${res.status}`);
  const xml = await res.text();
  if (!xml.includes("<rss")) throw new Error("Letterboxd didn't return an RSS feed");
  return xml;
}

/** Diary items only; lists and other activity have no filmTitle/watchedDate. */
export function parseFeed(xml: string): Row[] {
  const rows: Row[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = tag(item, "letterboxd:filmTitle");
    const date = tag(item, "letterboxd:watchedDate");
    if (!title || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const year = Number(tag(item, "letterboxd:filmYear")) || null;
    const description = tag(item, "description") ?? "";
    const tmdbMovie = tag(item, "tmdb:movieId");
    const tmdbTv = tag(item, "tmdb:tvId");
    const isReview = (tag(item, "guid") ?? "").startsWith("letterboxd-review");
    const text = description
      .replace(/<img[^>]*>/g, "")
      .replace(/<\/p>\s*<p>/g, "\n\n")
      .replace(/<[^>]+>/g, "")
      .trim();
    rows.push({
      kind: tmdbTv && !tmdbMovie ? "show" : "movie",
      title,
      year,
      status: "done",
      started_on: date,
      finished_on: date,
      rating: toRating(tag(item, "letterboxd:memberRating")),
      rewatch: tag(item, "letterboxd:rewatch") === "Yes",
      liked: tag(item, "letterboxd:memberLike") === "Yes",
      url: tag(item, "link") ?? null,
      image_url: description.match(/<img[^>]+src="([^"]+)"/)?.[1] ?? null,
      external_ids: { ...(tmdbMovie ? { tmdb_movie: tmdbMovie } : {}), ...(tmdbTv ? { tmdb_tv: tmdbTv } : {}) },
      notes: isReview && text ? text.slice(0, 8000) : null,
      source_id: "letterboxd",
      source_ref: ref(date, title, year),
    });
  }
  return rows;
}

function dedupe(rows: Row[]): Row[] {
  return [...new Map(rows.map((r) => [r.source_ref, r])).values()];
}

export async function connect(username: string) {
  const user = username.trim().replace(/^@/, "");
  if (!USERNAME.test(user)) throw new Error("That doesn't look like a Letterboxd username");
  parseFeed(await fetchFeed(user)); // validates the user exists and the feed parses
  ok(await db().from("life_sources").update({ status: "connected", config: { username: user } }).eq("id", "letterboxd").select("id").single());
}

/** Upsert the feed's diary entries. RSS rows are the richest, so they update existing ones. */
export async function syncRecent(): Promise<number> {
  const src = await getSource("letterboxd");
  const user = (src.config as { username?: string } | null)?.username;
  if (!user) throw new Error("No Letterboxd username saved");
  const rows = dedupe(parseFeed(await fetchFeed(user)));
  if (rows.length) exec(await db().from("life_media").upsert(rows, { onConflict: "source_id,source_ref" }));
  return rows.length;
}

// ───────────── diary.csv import ─────────────

/** RFC 4180-ish: quoted fields, doubled quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    out.push(row);
    row = [];
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") endField();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      endRow();
    } else field += c;
  }
  if (field || row.length) endRow();
  return out.filter((r) => r.some((v) => v !== ""));
}

/**
 * Import Letterboxd's diary.csv (or reviews.csv) export. Existing rows are left alone,
 * so a re-import or an import after RSS sync never overwrites richer data.
 */
export async function importDiaryCsv(text: string): Promise<{ rows: number; skipped: number }> {
  const [header, ...lines] = parseCsv(text);
  if (!header) throw new Error("Empty file");
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const iName = col("name"), iYear = col("year"), iUri = col("letterboxd uri"), iRating = col("rating");
  const iRewatch = col("rewatch"), iReview = col("review"), iWatched = col("watched date"), iDate = col("date");
  if (iName < 0 || (iWatched < 0 && iDate < 0)) {
    throw new Error("Expected Letterboxd's diary.csv (columns Name, Year, Watched Date…)");
  }

  let skipped = 0;
  const rows: Row[] = [];
  for (const l of lines) {
    const title = l[iName]?.trim();
    const date = (iWatched >= 0 && l[iWatched]) || l[iDate];
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) {
      skipped++;
      continue;
    }
    const year = Number(l[iYear]) || null;
    rows.push({
      kind: "movie",
      title,
      year,
      status: "done",
      started_on: date,
      finished_on: date,
      rating: toRating(l[iRating]),
      rewatch: (l[iRewatch] ?? "").toLowerCase() === "yes",
      url: l[iUri] || null,
      notes: iReview >= 0 && l[iReview] ? l[iReview].slice(0, 8000) : null,
      source_id: "letterboxd",
      source_ref: ref(date, title, year),
    });
  }

  const unique = dedupe(rows);
  for (let i = 0; i < unique.length; i += 500) {
    exec(
      await db()
        .from("life_media")
        .upsert(unique.slice(i, i + 500), { onConflict: "source_id,source_ref", ignoreDuplicates: true }),
    );
  }
  return { rows: unique.length, skipped };
}
