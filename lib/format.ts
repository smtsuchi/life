export const miles = (m: number | null | undefined) => (m ? (m / 1609.344).toFixed(m >= 16093 ? 1 : 2) : "0");

export function duration(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** min/mi pace from meters and seconds */
export function pace(distance_m: number | null | undefined, seconds: number | null | undefined) {
  if (!distance_m || !seconds) return "–";
  const spm = seconds / (distance_m / 1609.344);
  const mm = Math.floor(spm / 60);
  const ss = Math.round(spm % 60);
  return `${mm}:${String(ss).padStart(2, "0")}/mi`;
}

export const time = (iso: string, tz = "America/New_York") =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });

export function ago(iso: string | null | undefined) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

/** 1–10 rating as Letterboxd-style stars (8 → ★★★★). */
export function stars(rating: number | null | undefined) {
  if (!rating) return "";
  return "★".repeat(Math.floor(rating / 2)) + (rating % 2 ? "½" : "");
}
