import "server-only";
import { connection } from "next/server";
import { need } from "../env";

/**
 * Whether Google sign-in is turned on in the Supabase project (public /auth/v1/settings).
 * Lets the login page explain instead of sending you to Supabase's raw
 * "provider is not enabled" error. Remembered for 10 minutes per server instance; fails open
 * (unremembered) within 1.5 s, so a slow or failed check never hides the button or stalls the page.
 */
let memo: { value: boolean; at: number } | null = null;
const TTL_MS = 10 * 60_000;

export async function googleEnabled(): Promise<boolean> {
  await connection(); // request time only: reads the clock and the network
  if (memo && Date.now() - memo.at < TTL_MS) return memo.value;
  try {
    const res = await fetch(`${need("NEXT_PUBLIC_SUPABASE_URL")}/auth/v1/settings`, {
      headers: { apikey: need("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") },
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
    });
    if (!res.ok) return true;
    const body = (await res.json()) as { external?: { google?: boolean } };
    memo = { value: body.external?.google !== false, at: Date.now() };
    return memo.value;
  } catch {
    return true;
  }
}
