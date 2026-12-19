import { OAuthError, token } from "@/lib/oauth/server";
import { corsJson, preflight } from "@/lib/oauth/cors";

// OAuth 2.1 token endpoint (authorization_code + PKCE, refresh_token).
export async function POST(req: Request) {
  const type = req.headers.get("content-type") || "";
  let form: URLSearchParams;
  if (type.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as Record<string, string>;
    form = new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v)]));
  } else {
    form = new URLSearchParams(await req.text());
  }
  try {
    return corsJson(await token(form));
  } catch (e) {
    if (e instanceof OAuthError) return corsJson({ error: e.code, error_description: e.description }, e.status);
    console.error(e);
    return corsJson({ error: "server_error" }, 500);
  }
}
export const OPTIONS = preflight;
