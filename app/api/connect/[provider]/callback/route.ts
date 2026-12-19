import { after, NextResponse, type NextRequest } from "next/server";
import { currentOwner } from "@/lib/auth";
import { checkState } from "@/lib/sources/common";
import { syncSource } from "@/lib/sources/registry";
import * as strava from "@/lib/sources/strava";
import * as spotify from "@/lib/sources/spotify";

/** OAuth redirect target for each provider. Exchanges the code, then kicks off a first sync. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/connect/[provider]/callback">) {
  const back = (q: string) => NextResponse.redirect(new URL(`/settings?${q}`, req.url));
  if (!(await currentOwner())) return NextResponse.redirect(new URL("/login", req.url));
  const { provider } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return back(`error=${encodeURIComponent(`${provider}: ${sp.get("error")}`)}`);
  if (!(await checkState(provider, sp.get("state")))) return back("error=state_mismatch");
  const code = sp.get("code");
  if (!code) return back("error=missing_code");

  try {
    if (provider === "strava") {
      const scope = sp.get("scope");
      if (!scope?.includes("activity:read_all")) return back("error=strava_needs_activity_read_all");
      await strava.exchangeCode(code, scope);
      after(async () => {
        await strava.syncGear().catch(console.error);
        await syncSource("strava", "backfill");
      });
    } else if (provider === "spotify") {
      await spotify.exchangeCode(code);
      after(() => syncSource("spotify", "backfill"));
    } else {
      return back("error=unknown_provider");
    }
  } catch (e) {
    return back(`error=${encodeURIComponent(e instanceof Error ? e.message : "connect failed")}`);
  }
  return back(`connected=${provider}`);
}
