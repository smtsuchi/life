import { NextResponse, type NextRequest } from "next/server";
import { authClient } from "@/lib/supabase/server";
import { isOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";

/**
 * Where Google sign-in and magic links land (PKCE): swap the code for a session,
 * then make sure it's the owner. The Supabase project is shared with the wedding
 * site, so Google sign-in will create an account for anyone who tries; a non-owner
 * is signed out, and an account this attempt just created is deleted again.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const back = (error: string) =>
    NextResponse.redirect(new URL(`/login?error=${error}${next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`, siteUrl()));

  if (params.get("error")) return back("denied");
  const code = params.get("code");
  if (!code) return back("link");

  const sb = await authClient();
  const { data, error } = await sb.auth.exchangeCodeForSession(code);
  if (error || !data.user) return back("link");

  if (!isOwner(data.user.email)) {
    await sb.auth.signOut();
    const justCreated = Date.now() - new Date(data.user.created_at).getTime() < 5 * 60_000;
    if (justCreated) await db().auth.admin.deleteUser(data.user.id);
    return back("not_allowed");
  }
  return NextResponse.redirect(new URL(next, siteUrl()));
}
