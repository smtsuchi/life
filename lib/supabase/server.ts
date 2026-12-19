import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { need } from "../env";

/** Cookie-bound Supabase client, used only for auth (sign in/out, current user). */
export async function authClient() {
  const store = await cookies();
  return createServerClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a Server Component, where cookies are read-only. The proxy refreshes sessions.
        }
      },
    },
  });
}
