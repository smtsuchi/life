import { connection } from "next/server";
import { protectedResourceHandler } from "mcp-handler";
import { siteUrl } from "@/lib/env";
import { preflight } from "@/lib/oauth/cors";

// RFC 9728 Protected Resource Metadata for /api/mcp. Served at both
// /.well-known/oauth-protected-resource and /.well-known/oauth-protected-resource/api/mcp.
export async function GET(req: Request) {
  await connection();
  return protectedResourceHandler({ authServerUrls: [siteUrl()], resourceUrl: `${siteUrl()}/api/mcp` })(req);
}
export const OPTIONS = preflight;
