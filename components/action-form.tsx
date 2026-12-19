"use client";

import { useActionState, useRef, useEffect, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/app/(dashboard)/actions";

type Action = (prev: ActionResult, f: FormData) => Promise<ActionResult>;

/** A form bound to a server action that returns { ok, message, secret? }; shows the result inline. */
export function ActionForm({ action, children, className = "", resetOnSuccess = true }: { action: Action; children: ReactNode; className?: string; resetOnSuccess?: boolean }) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      {state && (
        <p className={`mt-2 text-sm ${state.ok ? "text-good" : "text-bad"}`} role="status">
          {state.message}
        </p>
      )}
      {state?.secret && (
        <code className="mt-2 block break-all rounded-lg border border-line bg-panel-2 p-2 text-xs" onClick={(e) => navigator.clipboard?.writeText((e.target as HTMLElement).innerText)}>
          {state.secret}
        </code>
      )}
    </form>
  );
}

export function Submit({ children, variant = "primary", className = "" }: { children: ReactNode; variant?: "primary" | "ghost"; className?: string }) {
  const { pending } = useFormStatus();
  const styles = variant === "primary" ? "bg-accent text-white hover:opacity-90" : "border border-line hover:bg-panel-2";
  return (
    <button type="submit" disabled={pending} className={`rounded-lg px-3 py-2 text-sm font-medium transition disabled:opacity-50 ${styles} ${className}`}>
      {pending ? "…" : children}
    </button>
  );
}
