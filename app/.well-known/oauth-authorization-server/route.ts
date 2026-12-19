import { connection } from "next/server";
import { authServerMetadata } from "@/lib/oauth/server";
import { corsJson, preflight } from "@/lib/oauth/cors";

// RFC 8414 Authorization Server Metadata.
export async function GET() {
  await connection();
  return corsJson(authServerMetadata());
}
export const OPTIONS = preflight;
