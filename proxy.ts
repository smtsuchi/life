import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic auth gate for every page. Refreshes the Supabase session cookie and
 * sends signed-out visitors to /login. The real check is requireOwner() in the
 * data layer; this only keeps pages from rendering their shell to strangers.
 *
 * Token-authenticated routes (ingest, webhooks, MCP, OAuth, cron) are excluded
 * in the matcher and check their own credentials.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;
  const { pathname, search } = request.nextUrl;

  // /login and the /auth/callback sign-in return must work while signed out.
  if (!signedIn && pathname !== "/login" && !pathname.startsWith("/auth/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: [
    // Everything except: static assets, token-authenticated APIs, OAuth endpoints and discovery docs.
    "/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest|api/(?:ingest|webhooks|mcp|cron|sync|oauth)|oauth/(?:token|register)|\\.well-known).*)",
  ],
};
