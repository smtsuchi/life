import { timezone } from "./env";

/** YYYY-MM-DD for an instant in the configured local timezone. */
export function localDate(at: Date | string = new Date(), tz = timezone()): string {
  const d = typeof at === "string" ? new Date(at) : at;
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Local date N days before today. */
export const daysAgo = (n: number, tz = timezone()): string => localDate(new Date(Date.now() - n * 86400_000), tz);

/** Parse an optional client-provided timestamp; fall back to now. Rejects garbage. */
export function parseWhen(v: unknown): Date {
  if (v == null || v === "") return new Date();
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new Error("invalid timestamp");
  return d;
}

/** Day of year and fraction of the year elapsed, in local time. */
export function yearProgress(now = new Date(), tz = timezone()) {
  const today = localDate(now, tz);
  const year = Number(today.slice(0, 4));
  const start = Date.UTC(year, 0, 1);
  const day = Math.floor((Date.UTC(year, Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10))) - start) / 86400000) + 1;
  const days = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
  return { year, day, days, pct: day / days };
}
