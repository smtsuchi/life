import { OAuthError, registerClient } from "@/lib/oauth/server";
import { corsJson, preflight } from "@/lib/oauth/cors";

// RFC 7591 Dynamic Client Registration.
export async function POST(req: Request) {
  try {
    return corsJson(await registerClient(await req.json().catch(() => null)), 201);
  } catch (e) {
    if (e instanceof OAuthError) return corsJson({ error: e.code, error_description: e.description }, e.status);
    throw e;
  }
}
export const OPTIONS = preflight;
