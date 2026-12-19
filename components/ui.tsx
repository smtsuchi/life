import type { ReactNode } from "react";

/** Shared shell for every widget. */
export function Widget({ title, action, children, className = "" }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-panel p-4 sm:p-5 ${className}`}>
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-muted">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

export function Button({ children, variant = "primary", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-accent text-white hover:opacity-90",
    ghost: "border border-line hover:bg-panel-2",
    danger: "border border-bad/50 text-bad hover:bg-bad/10",
  }[variant];
  return (
    <button {...rest} className={`rounded-lg px-3 py-2 text-sm font-medium transition disabled:opacity-50 ${styles} ${rest.className ?? ""}`}>
      {children}
    </button>
  );
}

/** Thin horizontal progress bar with a target marker at 100%. */
export function Bar({ value, target, color = "var(--accent)" }: { value: number; target: number; color?: string }) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-panel-2" role="meter" aria-valuenow={value} aria-valuemax={target}>
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function Skeleton({ className = "h-24" }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl border border-line bg-panel ${className}`} />;
}
