import "server-only";
import { need } from "../env";

/**
 * Whether Google sign-in is turned on in the Supabase project (public /auth/v1/settings).
 * Lets the login page explain instead of sending you to Supabase's raw
 * "provider is not enabled" error. Fails open, so a network blip never hides the button.
 */
export async function googleEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${need("NEXT_PUBLIC_SUPABASE_URL")}/auth/v1/settings`, {
      headers: { apikey: need("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) return true;
    const body = (await res.json()) as { external?: { google?: boolean } };
    return body.external?.google !== false;
  } catch {
    return true;
  }
}
