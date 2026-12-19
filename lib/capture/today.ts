import "server-only";
import { db, ok } from "../db";
import { localDate } from "../time";
import { foodTotals } from "./index";

export type Targets = { kcal: number; protein_g: number; water_glasses: number; steps: number; sleep_min: number };
export const DEFAULT_TARGETS: Targets = { kcal: 2600, protein_g: 160, water_glasses: 8, steps: 10000, sleep_min: 480 };

export async function getTargets(): Promise<Targets> {
  const { data } = await db().from("life_meta").select("value").eq("key", "targets").maybeSingle();
  return { ...DEFAULT_TARGETS, ...((data?.value as Partial<Targets>) ?? {}) };
}

/** Everything the Today view, the MCP get_today tool and the phone widget need. */
export async function getToday(date = localDate()) {
  const sb = db();
  const [targets, food, meals, entries, habits, checks, acts, wins, metrics, lastListen] = await Promise.all([
    getTargets(),
    foodTotals(date),
    sb.from("life_meals").select("id,eaten_at,meal_type,description,kcal,protein_g").eq("date", date).order("eaten_at"),
    sb.from("life_entries").select("kind,value,text,occurred_at").eq("date", date).order("occurred_at"),
    sb.from("life_habits").select("id,name,emoji").eq("active", true).order("sort_order"),
    sb.from("life_habit_checks").select("habit_id,done").eq("date", date),
    sb.from("life_activities").select("id,type,name,start_at,duration_s,distance_m,avg_hr,source_id,polyline").eq("date", date).order("start_at"),
    sb.from("life_accomplishments").select("id,title,area").eq("date", date),
    sb.from("life_metrics_daily").select("metric,value,unit,source_id").eq("date", date),
    sb.from("life_listens").select("played_at,track,artist,album").order("played_at", { ascending: false }).limit(1),
  ]);
  const ents = ok(entries) ?? [];
  const latest = (k: string) => [...ents].reverse().find((e) => e.kind === k)?.value ?? null;
  const sumOf = (k: string) => ents.filter((e) => e.kind === k).reduce((s, e) => s + (e.value ?? 1), 0);
  const done = new Set((ok(checks) ?? []).filter((c) => c.done).map((c) => c.habit_id));
  const metric = Object.fromEntries((ok(metrics) ?? []).map((m) => [m.metric, m.value]));

  return {
    date,
    targets,
    food: { ...food, meals: ok(meals) ?? [] },
    checkin: { mood: latest("mood"), energy: latest("energy"), stress: latest("stress"), done: latest("mood") != null },
    water_glasses: sumOf("water"),
    caffeine_mg: sumOf("caffeine"),
    alcohol_drinks: sumOf("alcohol"),
    habits: (ok(habits) ?? []).map((h) => ({ ...h, done: done.has(h.id) })),
    activities: ok(acts) ?? [],
    wins: ok(wins) ?? [],
    metrics: metric as Record<string, number>,
    last_listen: ok(lastListen)?.[0] ?? null,
  };
}
export type Today = Awaited<ReturnType<typeof getToday>>;
