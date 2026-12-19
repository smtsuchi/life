import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerTools } from "@/lib/mcp/tools";
import { SCOPE, verifyBearer } from "@/lib/oauth/server";
import { siteUrl } from "@/lib/env";

/**
 * MCP server (Streamable HTTP) for the Claude app's custom connector.
 * Auth: OAuth access token from /oauth/token, or an ingest key with the mcp scope
 * (for clients that can send headers, e.g. Claude Code).
 */
const handler = createMcpHandler((server) => registerTools(server), {
  serverInfo: { name: "life-dashboard", version: "0.1.0" },
});

const authed = withMcpAuth(handler, (_req, token) => verifyBearer(token), {
  required: true,
  requiredScopes: [SCOPE],
  resourceMetadataPath: "/.well-known/oauth-protected-resource/api/mcp",
  resourceUrl: siteUrl(),
});

export { authed as GET, authed as POST, authed as DELETE };
