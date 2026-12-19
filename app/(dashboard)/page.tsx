import { Suspense, cache } from "react";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getToday, type Today } from "@/lib/capture/today";
import { nowPlaying } from "@/lib/sources/spotify";
import { daysAgo, localDate } from "@/lib/time";
import { ago, stars, duration, miles, pace, time } from "@/lib/format";
import { Bar, Empty, Skeleton, Widget } from "@/components/ui";
import { ActionForm, Submit } from "@/components/action-form";
import { addHabit, addWin, bump, checkin, deleteMeal, logAnything, logMealText, toggleHabit } from "./actions";

const today = cache(async () => {
  await requireOwner();
  return getToday();
});

export default function TodayPage() {
  return (
    <main className="flex flex-col gap-4">
      <ActionForm action={logAnything} className="rounded-2xl border border-line bg-panel p-3">
        <div className="flex gap-2">
          <input name="text" className="min-w-0 flex-1" placeholder='Log anything: "ran 5 easy, mood 8, oatmeal with berries, 2 coffees"' autoComplete="off" />
          <Submit>Log</Submit>
        </div>
      </ActionForm>
      <Suspense fallback={<Grid />}>
        <Widgets />
      </Suspense>
    </main>
  );
}

function Grid() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-48" />
      ))}
    </div>
  );
}

async function Widgets() {
  const t = await today();
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <Fuel t={t} />
      <Checkin t={t} />
      <Habits t={t} />
      <Activity t={t} />
      <Suspense fallback={<Skeleton className="h-48" />}>
        <Training />
      </Suspense>
      <Drinks t={t} />
      <Wins t={t} />
      <Suspense fallback={<Skeleton className="h-48" />}>
        <Music last={t.last_listen} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-48" />}>
        <Films />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-48" />}>
        <Freshness />
      </Suspense>
    </div>
  );
}

function Fuel({ t }: { t: Today }) {
  const f = t.food;
  return (
    <Widget title="Fuel" className="lg:row-span-2">
      <div className="mb-1 flex items-baseline justify-between tabular">
        <span className="text-2xl font-semibold">{Math.round(f.kcal)}</span>
        <span className="text-sm text-muted">/ {t.targets.kcal} kcal</span>
      </div>
      <Bar value={f.kcal} target={t.targets.kcal} color="var(--c1)" />
      <div className="mb-1 mt-3 flex items-baseline justify-between tabular">
        <span className="text-lg font-semibold">{Math.round(f.protein_g)}g</span>
        <span className="text-sm text-muted">/ {t.targets.protein_g}g protein</span>
      </div>
      <Bar value={f.protein_g} target={t.targets.protein_g} color="var(--c2)" />
      <p className="mt-2 text-xs text-muted tabular">
        Carbs {Math.round(f.carbs_g)}g · Fat {Math.round(f.fat_g)}g · Fiber {Math.round(f.fiber_g)}g
      </p>

      <ul className="mt-4 flex flex-col divide-y divide-line">
        {f.meals.map((m) => (
          <li key={m.id} className="group flex items-start justify-between gap-2 py-2 text-sm">
            <div>
              <span className="text-muted">{time(m.eaten_at)} · {m.meal_type}</span>
              <p>{m.description}</p>
            </div>
            <div className="flex items-center gap-2 tabular">
              <span className="whitespace-nowrap text-muted">{Math.round(m.kcal ?? 0)} kcal</span>
              <form action={deleteMeal}>
                <input type="hidden" name="id" value={m.id} />
                <button className="text-xs text-muted opacity-0 hover:text-bad group-hover:opacity-100" aria-label="Delete meal">✕</button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      {!f.meals.length && <Empty>No meals yet. Tell Claude, use a Shortcut, or type one below.</Empty>}

      <ActionForm action={logMealText} className="mt-3">
        <div className="flex gap-2">
          <input name="text" className="min-w-0 flex-1" placeholder="chipotle bowl, double chicken, no rice" autoComplete="off" />
          <Submit variant="ghost">Add</Submit>
        </div>
      </ActionForm>
    </Widget>
  );
}

function Checkin({ t }: { t: Today }) {
  if (t.checkin.done)
    return (
      <Widget title="Check-in">
        <div className="grid grid-cols-3 gap-2 text-center tabular">
          {(["mood", "energy", "stress"] as const).map((k) => (
            <div key={k} className="rounded-xl bg-panel-2 p-3">
              <div className="text-2xl font-semibold">{t.checkin[k] ?? "–"}</div>
              <div className="text-xs text-muted">{k}</div>
            </div>
          ))}
        </div>
      </Widget>
    );
  const scale = (name: string, label: string, def: number) => (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <select name={name} defaultValue={def} className="w-20">
        {Array.from({ length: 10 }, (_, i) => (
          <option key={i + 1}>{i + 1}</option>
        ))}
      </select>
    </label>
  );
  return (
    <Widget title="Check-in">
      <form action={checkin} className="flex flex-col gap-2">
        {scale("mood", "Mood", 7)}
        {scale("energy", "Energy", 6)}
        {scale("stress", "Stress", 4)}
        <input name="note" placeholder="One line about today" />
        <input name="gratitude" placeholder="Grateful for…" />
        <Submit>Save check-in</Submit>
      </form>
    </Widget>
  );
}

function Habits({ t }: { t: Today }) {
  const done = t.habits.filter((h) => h.done).length;
  return (
    <Widget title="Habits" action={<span className="text-xs text-muted tabular">{done}/{t.habits.length}</span>}>
      <ul className="flex flex-col gap-1.5">
        {t.habits.map((h) => (
          <li key={h.id}>
            <form action={toggleHabit}>
              <input type="hidden" name="habit" value={h.name} />
              <input type="hidden" name="done" value={String(!h.done)} />
              <button className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-panel-2 ${h.done ? "text-muted line-through" : ""}`}>
                <span className={`grid h-5 w-5 place-items-center rounded-md border ${h.done ? "border-good bg-good text-bg" : "border-line"}`}>{h.done ? "✓" : ""}</span>
                {h.emoji && <span>{h.emoji}</span>}
                {h.name}
              </button>
            </form>
          </li>
        ))}
      </ul>
      {!t.habits.length && <Empty>Add up to 5 habits to start.</Empty>}
      <form action={addHabit} className="mt-3 flex gap-2">
        <input name="emoji" placeholder="🙂" className="w-12 shrink-0 px-0 text-center" maxLength={4} />
        <input name="name" placeholder="New habit" className="min-w-0 flex-1" required />
        <Submit variant="ghost">Add</Submit>
      </form>
    </Widget>
  );
}

function Activity({ t }: { t: Today }) {
  const steps = t.metrics.steps;
  return (
    <Widget title="Activity today">
      {steps != null && (
        <div className="mb-3">
          <div className="mb-1 flex justify-between text-sm tabular">
            <span>{Math.round(steps).toLocaleString()} steps</span>
            <span className="text-muted">{t.targets.steps.toLocaleString()}</span>
          </div>
          <Bar value={steps} target={t.targets.steps} color="var(--c5)" />
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {t.activities.map((a) => (
          <li key={a.id} className="rounded-xl bg-panel-2 p-3 text-sm">
            <div className="flex justify-between">
              <span className="font-medium">{a.name || a.type}</span>
              <span className="text-xs text-muted">{a.source_id}</span>
            </div>
            <div className="mt-1 text-muted tabular">
              {a.distance_m ? `${miles(a.distance_m)} mi · ${pace(a.distance_m, a.duration_s)} · ` : ""}
              {duration(a.duration_s)}
              {a.avg_hr ? ` · ${a.avg_hr} bpm` : ""}
            </div>
          </li>
        ))}
      </ul>
      {!t.activities.length && steps == null && <Empty>No activity yet today.</Empty>}
    </Widget>
  );
}

async function Training() {
  await requireOwner();
  const now = localDate();
  const year = now.slice(0, 4);
  const weekAgo = daysAgo(6);
  const { data } = await db()
    .from("life_activities")
    .select("date,type,distance_m,duration_s")
    .in("type", ["run", "trail_run"])
    .gte("date", `${Number(year) - 1}-01-01`);
  const runs = data ?? [];
  const sum = (rows: typeof runs) => rows.reduce((s, r) => s + (r.distance_m ?? 0), 0);
  const ytd = runs.filter((r) => r.date >= `${year}-01-01`);
  const lastYearSameDay = runs.filter((r) => r.date >= `${Number(year) - 1}-01-01` && r.date <= `${Number(year) - 1}${now.slice(4)}`);
  const week = runs.filter((r) => r.date >= weekAgo);
  const goal = 1200; // TODO: read from the 2027 mileage goal once goals exist
  return (
    <Widget title={`Running ${year}`}>
      <div className="flex items-baseline justify-between tabular">
        <span className="text-2xl font-semibold">{miles(sum(ytd))} mi</span>
        <span className="text-sm text-muted">{ytd.length} runs</span>
      </div>
      <p className="mt-1 text-xs text-muted tabular">
        Last year by today: {miles(sum(lastYearSameDay))} mi · Last 7 days: {miles(sum(week))} mi
      </p>
      <div className="mt-3">
        <Bar value={sum(ytd) / 1609.344} target={goal} color="var(--c3)" />
        <p className="mt-1 text-xs text-muted">Goal {goal} mi (placeholder until goals are set)</p>
      </div>
    </Widget>
  );
}

function Drinks({ t }: { t: Today }) {
  const item = (kind: string, label: string, value: number, target?: number) => (
    <form action={bump} className="flex items-center justify-between gap-2 rounded-xl bg-panel-2 p-3">
      <input type="hidden" name="kind" value={kind} />
      <div className="tabular">
        <div className="text-lg font-semibold">
          {value}
          {target ? <span className="text-sm font-normal text-muted"> / {target}</span> : null}
        </div>
        <div className="text-xs text-muted">{label}</div>
      </div>
      <button className="h-8 w-8 rounded-full border border-line text-lg hover:bg-panel" aria-label={`Add ${label}`}>+</button>
    </form>
  );
  return (
    <Widget title="Water · caffeine · alcohol">
      <div className="grid gap-2">
        {item("water", "glasses of water", t.water_glasses, t.targets.water_glasses)}
        {item("caffeine", "mg caffeine (+95)", t.caffeine_mg)}
        {item("alcohol", "drinks", t.alcohol_drinks)}
      </div>
    </Widget>
  );
}

function Wins({ t }: { t: Today }) {
  return (
    <Widget title="Wins today">
      <ul className="flex flex-col gap-1 text-sm">
        {t.wins.map((w) => (
          <li key={w.id}>
            🏆 {w.title} <span className="text-xs text-muted">· {w.area}</span>
          </li>
        ))}
      </ul>
      {!t.wins.length && <Empty>Nothing yet. Small ones count.</Empty>}
      <form action={addWin} className="mt-3 flex gap-2">
        <input name="title" placeholder="Shipped the thing" className="min-w-0 flex-1" required />
        <select name="area" defaultValue="life" className="w-24 shrink-0">
          {["life", "career", "fitness", "health", "money", "relationships", "fun", "growth"].map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <Submit variant="ghost">Add</Submit>
      </form>
    </Widget>
  );
}

async function Music({ last }: { last: Today["last_listen"] }) {
  await requireOwner();
  const np = await nowPlaying();
  return (
    <Widget title={np?.playing ? "Now playing" : "Music"}>
      {np ? (
        <a href={np.url} target="_blank" rel="noreferrer" className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- remote album art, tiny */}
          {np.art && <img src={np.art} alt="" className="h-16 w-16 rounded-lg" />}
          <div className="min-w-0">
            <p className="truncate font-medium">{np.track}</p>
            <p className="truncate text-sm text-muted">{np.artist}</p>
            <p className="truncate text-xs text-muted">{np.album}</p>
          </div>
        </a>
      ) : last ? (
        <div className="text-sm">
          <p className="text-muted">Last played {ago(last.played_at)}</p>
          <p className="font-medium">{last.track}</p>
          <p className="text-muted">{last.artist}</p>
        </div>
      ) : (
        <Empty>Connect Spotify and Last.fm in Settings.</Empty>
      )}
    </Widget>
  );
}

async function Films() {
  await requireOwner();
  const year = localDate().slice(0, 4);
  const [recent, count] = await Promise.all([
    db().from("life_media").select("id,title,year,rating,rewatch,liked,finished_on,url,image_url").eq("kind", "movie").order("finished_on", { ascending: false }).order("id", { ascending: false }).limit(4),
    db().from("life_media").select("id", { count: "exact", head: true }).eq("kind", "movie").gte("finished_on", `${year}-01-01`),
  ]);
  const films = recent.data ?? [];
  return (
    <Widget title={`Films ${year}`}>
      <p className="tabular text-3xl font-semibold">
        {count.count ?? 0} <span className="text-sm font-normal text-muted">watched</span>
      </p>
      <ul className="mt-3 flex flex-col gap-2 text-sm">
        {films.map((f) => (
          <li key={f.id} className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- remote poster, tiny */}
            {f.image_url ? <img src={f.image_url} alt="" className="h-12 w-8 shrink-0 rounded object-cover" /> : <div className="h-12 w-8 shrink-0 rounded bg-panel-2" />}
            <div className="min-w-0 flex-1">
              <a href={f.url ?? undefined} target="_blank" rel="noreferrer" className="block truncate font-medium hover:underline">
                {f.title} {f.year && <span className="font-normal text-muted">{f.year}</span>}
              </a>
              <p className="text-xs text-muted">
                <span className="text-warn">{stars(f.rating)}</span>
                {f.liked ? " ♥" : ""}
                {f.rewatch ? " · rewatch" : ""} · {f.finished_on}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {!films.length && <Empty>Connect Letterboxd in Settings.</Empty>}
    </Widget>
  );
}

async function Freshness() {
  await requireOwner();
  const { data } = await db().from("life_sources").select("id,status,last_synced_at").neq("status", "disconnected").neq("id", "manual");
  const dot = (s: string) => (s === "connected" ? "bg-good" : s === "error" ? "bg-bad" : "bg-warn");
  return (
    <Widget title="Sources">
      <ul className="flex flex-col gap-1.5 text-sm">
        {(data ?? []).map((s) => (
          <li key={s.id} className="flex items-center justify-between">
            <span className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${dot(s.status)}`} />
              {s.id}
            </span>
            <span className="text-xs text-muted">{ago(s.last_synced_at)}</span>
          </li>
        ))}
      </ul>
      {!data?.length && <Empty>Nothing connected yet. Head to Settings.</Empty>}
    </Widget>
  );
}
