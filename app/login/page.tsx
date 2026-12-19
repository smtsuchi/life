import { Suspense } from "react";
import { redirect } from "next/navigation";
import { authClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui";

/** Only allow same-site relative paths as post-login destinations. */
const safeNext = (n: unknown) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") ? n : "/");

async function signIn(formData: FormData) {
  "use server";
  const sb = await authClient();
  const { error } = await sb.auth.signInWithPassword({
    email: String(formData.get("email") || ""),
    password: String(formData.get("password") || ""),
  });
  const next = safeNext(formData.get("next"));
  if (error) redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  redirect(next);
}

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  return (
    <form action={signIn} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={safeNext(sp.next)} />
      <input name="email" type="email" autoComplete="email" placeholder="Email" required />
      <input name="password" type="password" autoComplete="current-password" placeholder="Password" required />
      {sp.error && <p className="text-sm text-bad">Wrong email or password.</p>}
      <Button type="submit">Sign in</Button>
    </form>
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
