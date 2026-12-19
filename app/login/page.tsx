import { Suspense } from "react";
import { redirect } from "next/navigation";
import { authClient } from "@/lib/supabase/server";
import { isOwner } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";
import { googleEnabled } from "@/lib/supabase/providers";
import { Button } from "@/components/ui";

const callback = (next: string) => `${siteUrl()}/auth/callback${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`;
const withNext = (path: string, next: string) => `${path}${next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`;

async function signInWithGoogle(formData: FormData) {
  "use server";
  const next = safeNext(formData.get("next"));
  if (!(await googleEnabled())) redirect(withNext("/login?error=google_off", next));
  const sb = await authClient();
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback(next), queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) redirect(withNext("/login?error=google", next));
  redirect(data.url);
}

/** Backup sign-in. Only the owner's address gets a link; never creates accounts. */
async function sendMagicLink(formData: FormData) {
  "use server";
  const next = safeNext(formData.get("next"));
  const email = String(formData.get("email") || "").trim();
  if (isOwner(email) && process.env.LIFE_OWNER_EMAIL) {
    const sb = await authClient();
    const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: callback(next) } });
    if (error) redirect(withNext("/login?error=send", next));
  }
  // Same answer either way, so the page doesn't reveal which address is the owner's.
  redirect(withNext("/login?sent=1", next));
}

const ERRORS: Record<string, string> = {
  not_allowed: "That account isn't allowed here.",
  denied: "Sign-in was cancelled.",
  link: "That sign-in link is invalid or expired. Try again.",
  google: "Couldn't start Google sign-in.",
  google_off: "Google sign-in isn't set up yet. Use the email link below.",
  send: "Couldn't send the email. Try again in a minute.",
};

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const [sp, google] = await Promise.all([searchParams, googleEnabled()]);
  const next = safeNext(sp.next);
  const error = typeof sp.error === "string" ? (ERRORS[sp.error] ?? "Sign-in failed.") : null;
  return (
    <div className="flex flex-col gap-5">
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next} />
        <Button type="submit" disabled={!google} title={google ? undefined : "Google sign-in isn't enabled in Supabase yet"} className="flex w-full items-center justify-center gap-2">
          <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
            <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12s4.3 9.7 9.7 9.7c5.6 0 9.3-3.9 9.3-9.5 0-.6-.1-1.1-.2-1.6H12z" />
          </svg>
          Continue with Google
        </Button>
        {!google && <p className="mt-2 text-xs text-muted">Google sign-in isn&apos;t set up yet. Use the email link below.</p>}
      </form>
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" /> or email me a link <span className="h-px flex-1 bg-line" />
      </div>
      {sp.sent ? (
        <p className="text-sm text-muted">If that address can sign in here, a link is on its way. Open it on this device.</p>
      ) : (
        <form action={sendMagicLink} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={next} />
          <input name="email" type="email" autoComplete="email" placeholder="Email" required />
          <button type="submit" className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-panel-2">
            Send sign-in link
          </button>
        </form>
      )}
      {error && <p className="text-sm text-bad">{error}</p>}
    </div>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Life · 2027</h1>
        <p className="text-sm text-muted">Private dashboard</p>
      </div>
      <Suspense>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
