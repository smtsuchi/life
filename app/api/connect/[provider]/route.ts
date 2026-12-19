import { NextResponse, type NextRequest } from "next/server";
import { currentOwner } from "@/lib/auth";
import { newState } from "@/lib/sources/common";
import * as strava from "@/lib/sources/strava";
import * as spotify from "@/lib/sources/spotify";

/** Start an OAuth connect flow: /api/connect/strava, /api/connect/spotify */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/connect/[provider]">) {
  if (!(await currentOwner())) return NextResponse.redirect(new URL("/login", req.url));
  const { provider } = await ctx.params;
  const build = { strava: strava.authorizeUrl, spotify: spotify.authorizeUrl }[provider];
  if (!build) return NextResponse.json({ error: "unknown_provider" }, { status: 404 });
  try {
    return NextResponse.redirect(build(await newState(provider)));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "error";
    return NextResponse.redirect(new URL(`/settings?error=${encodeURIComponent(msg)}`, req.url));
  }
}
