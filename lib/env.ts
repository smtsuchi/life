import "server-only";

/** Read a required env var, throwing a clear error when it is missing. */
export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

export const opt = (name: string): string | undefined => process.env[name] || undefined;

/** Public origin of this deployment, without a trailing slash. */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

/** IANA timezone used to bucket timestamps into local dates. */
export const timezone = (): string => process.env.LIFE_TIMEZONE || "America/New_York";
