import { NextResponse } from "next/server";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
  "Cache-Control": "no-store",
};

export const preflight = () => new NextResponse(null, { status: 204, headers: CORS });
export const corsJson = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS });
