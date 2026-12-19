import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { need } from "./env";

let client: SupabaseClient | null = null;

/**
 * Server-only Supabase client using the secret key. Every life_* table has RLS
 * on with no policies, so this is the only way in. Never import from client code.
 */
export function db(): SupabaseClient {
  return (client ??= createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  }));
}

/** Throw on a Supabase error (or missing data), otherwise return data. */
export function ok<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  if (res.data == null) throw new Error("no rows returned");
  return res.data as NonNullable<T>;
}

/** Throw on a Supabase error; for writes that don't select rows back. */
export function exec(res: { error: { message: string } | null }): void {
  if (res.error) throw new Error(res.error.message);
}
