import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { yearProgress } from "@/lib/time";
import { signOut } from "./actions";

const NAV = [
  { href: "/", label: "Today" },
  { href: "/settings", label: "Settings" },
];

async function YearBar() {
  await connection();
  const y = yearProgress();
  return (
    <div className="flex items-center gap-3 text-xs text-muted tabular" title={`Day ${y.day} of ${y.days}`}>
      <span>
        {y.year} · day {y.day}/{y.days}
      </span>
      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-panel-2">
        <div className="h-full rounded-full bg-accent" style={{ width: `${(y.pct * 100).toFixed(1)}%` }} />
      </div>
      <span>{(y.pct * 100).toFixed(1)}%</span>
    </div>
  );
}

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 py-4">
        <nav className="flex items-center gap-1">
          <span className="mr-3 font-semibold">Life</span>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-panel hover:text-text">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-4">
          <Suspense fallback={<div className="h-4 w-48" />}>
            <YearBar />
          </Suspense>
          <form action={signOut}>
            <button className="text-xs text-muted hover:text-text">Sign out</button>
          </form>
        </div>
      </header>
      {children}
    </div>
  );
}
