import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { approve, denyRedirect, OAuthError, parseAuthorize } from "@/lib/oauth/server";
import { Button } from "@/components/ui";

/** Consent screen the Claude app sends you to when you add the connector. */

const PARAMS = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "scope", "resource"] as const;
const pick = (src: (k: string) => unknown) =>
  Object.fromEntries(PARAMS.map((k) => [k, typeof src(k) === "string" ? (src(k) as string) : undefined]));

async function decide(formData: FormData) {
  "use server";
  await requireOwner();
  const a = await parseAuthorize(pick((k) => formData.get(k)));
  redirect(formData.get("decision") === "approve" ? await approve(a) : denyRedirect(a));
}

async function Consent({ searchParams }: { searchParams: PageProps<"/oauth/authorize">["searchParams"] }) {
  const sp = await searchParams;
  const q = pick((k) => sp[k]);
  await requireOwner(`/oauth/authorize?${new URLSearchParams(q as Record<string, string>).toString()}`);
  let a;
  try {
    a = await parseAuthorize(q);
  } catch (e) {
    const msg = e instanceof OAuthError ? e.description : "Invalid request";
    return <p className="text-bad">Can&apos;t authorize: {msg}</p>;
  }
  return (
    <form action={decide} className="flex flex-col gap-5">
      {PARAMS.map((k) => (q[k] ? <input key={k} type="hidden" name={k} value={q[k]} /> : null))}
      <div className="rounded-xl border border-line bg-panel p-4">
        <p className="text-lg font-medium">{a.client.name}</p>
        <p className="text-sm text-muted">{a.client.host}</p>
      </div>
      <p className="text-sm">
        wants to <strong>read and write</strong> your life dashboard: log meals, check-ins, habits, wins and workouts, and read
        your daily summaries.
      </p>
      <p className="text-xs text-muted">Redirects to {new URL(a.redirect_uri).origin}. You can revoke access in Settings.</p>
      <div className="flex gap-2">
        <Button type="submit" name="decision" value="approve">Allow</Button>
        <Button type="submit" name="decision" value="deny" variant="ghost">Deny</Button>
      </div>
    </form>
  );
}

export default function AuthorizePage(props: PageProps<"/oauth/authorize">) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
      <h1 className="text-xl font-semibold">Connect to Life · 2027</h1>
      <Suspense fallback={<p className="text-muted">Checking request…</p>}>
        <Consent searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
