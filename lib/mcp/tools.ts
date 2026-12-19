import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { db, ok } from "../db";
import { localDate } from "../time";
import {
  checkHabit, logCheckin, logEntry, logExpense, logMeal, logMedia, logPeople, logWin, logWork, logWorkout, undoLast,
} from "../capture";
import {
  CheckinInput, EntryInput, ExpenseInput, HabitInput, MealInput, MediaInput, PersonInput, WinInput, WorkInput, WorkoutInput,
} from "../capture/schemas";
import { getToday } from "../capture/today";

/**
 * Tools the Claude app gets when this dashboard is added as a connector.
 * The chatting model does the language understanding (e.g. estimating a meal's
 * macros) and calls these with structured data; the server validates and stores.
 *
 * Anything *returned* to the model excludes sources whose API terms forbid AI
 * use (life_sources.ai_allowed = false, e.g. Strava, Oura) and rows marked private.
 */

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 1) }] });
const fail = (e: unknown) => ({ ...text(`Error: ${e instanceof Error ? e.message : String(e)}`), isError: true });
const wrap =
  <A,>(fn: (a: A) => Promise<unknown>) =>
  async (a: A) => {
    try {
      return text(await fn(a));
    } catch (e) {
      return fail(e);
    }
  };

async function aiAllowedSources(): Promise<Set<string>> {
  const rows = ok(await db().from("life_sources").select("id").eq("ai_allowed", true));
  return new Set(rows.map((r) => r.id));
}

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function registerTools(server: McpServer) {
  server.registerTool(
    "log_meal",
    {
      title: "Log a meal",
      description:
        "Log something the user ate or drank. YOU estimate each item's portion and macros (kcal, protein, carbs, fat, fiber) from the description, " +
        "using known restaurant nutrition when a place is named, then call this once per meal. Keep `description` as the user's own words. " +
        "Returns the stored meal and the day's running totals vs targets.",
      inputSchema: MealInput,
    },
    wrap(async (m: z.infer<typeof MealInput>) => {
      const { meal, day } = await logMeal(m, { channel: "mcp", parse_model: "mcp-client" });
      const { targets } = await getToday(meal.date);
      return { logged: meal, today: { ...day, kcal_target: targets.kcal, protein_target: targets.protein_g } };
    }),
  );

  server.registerTool(
    "log_entry",
    {
      title: "Log a measurement or note",
      description:
        "Log a single data point: mood/energy/stress/sleep_quality (1-10), water (glasses), caffeine (mg), alcohol (drinks), weight (lb), " +
        "symptom/injury/sick (text, value = severity 1-10), supplement, meditation/screen_time/reading (minutes), note, gratitude, intention.",
      inputSchema: EntryInput,
    },
    wrap((e: z.infer<typeof EntryInput>) => logEntry(e, "mcp")),
  );

  server.registerTool(
    "log_checkin",
    {
      title: "Daily check-in",
      description: "The daily check-in: mood (required), energy, stress (1-10), an optional one-line note and gratitude.",
      inputSchema: CheckinInput,
    },
    wrap((c: z.infer<typeof CheckinInput>) => logCheckin(c, "mcp")),
  );

  server.registerTool(
    "check_habit",
    { title: "Check off a habit", description: "Mark a habit done (or not) for a day. Call list_habits first if unsure of the name.", inputSchema: HabitInput },
    wrap((h: z.infer<typeof HabitInput>) => checkHabit(h)),
  );

  server.registerTool(
    "list_habits",
    { title: "List habits", description: "The user's active habits and whether each is done today.", inputSchema: z.object({}) },
    wrap(async () => (await getToday()).habits.map((h) => ({ name: h.name, done_today: h.done }))),
  );

  server.registerTool(
    "log_win",
    { title: "Log a win", description: "Record an accomplishment or win (feeds the brag doc and year timeline). Pick the best area.", inputSchema: WinInput },
    wrap((w: z.infer<typeof WinInput>) => logWin(w)),
  );

  server.registerTool(
    "log_work",
    { title: "Update today's work log", description: "Hours worked, focus rating, highlights and blockers. Highlights append to earlier entries for the day.", inputSchema: WorkInput },
    wrap((w: z.infer<typeof WorkInput>) => logWork(w)),
  );

  server.registerTool(
    "log_workout",
    {
      title: "Log a workout manually",
      description: "Log a workout that won't sync automatically (e.g. a lifting session with sets). Runs from Strava/Garmin sync on their own; don't duplicate them.",
      inputSchema: WorkoutInput,
    },
    wrap((w: z.infer<typeof WorkoutInput>) => logWorkout(w)),
  );

  server.registerTool(
    "log_expense",
    { title: "Log a cash/P2P expense", description: "Cash, Venmo or Zelle spending only. Card purchases sync from the bank.", inputSchema: ExpenseInput },
    wrap((x: z.infer<typeof ExpenseInput>) => logExpense(x)),
  );

  server.registerTool(
    "log_people",
    { title: "Log time with people", description: "Record who the user spent time with and what they did.", inputSchema: PersonInput },
    wrap((p: z.infer<typeof PersonInput>) => logPeople(p)),
  );

  server.registerTool(
    "log_media",
    { title: "Log a book, movie, show, game or podcast", description: "Track media started, finished or wanted, with an optional 1-10 rating.", inputSchema: MediaInput },
    wrap((m: z.infer<typeof MediaInput>) => logMedia(m)),
  );

  server.registerTool(
    "get_today",
    {
      title: "Today's summary",
      description: "Food totals vs targets, meals, check-in, water/caffeine/alcohol, habits, wins and manually-logged workouts for a day (default today).",
      inputSchema: z.object({ date: DATE.optional() }),
      annotations: { readOnlyHint: true },
    },
    wrap(async ({ date }: { date?: string }) => {
      const [t, allowed] = await Promise.all([getToday(date), aiAllowedSources()]);
      return {
        date: t.date,
        targets: t.targets,
        food: { kcal: t.food.kcal, protein_g: t.food.protein_g, carbs_g: t.food.carbs_g, fat_g: t.food.fat_g, meals: t.food.meals.map((m) => ({ time: m.eaten_at, type: m.meal_type, what: m.description, kcal: m.kcal, protein_g: m.protein_g })) },
        checkin: t.checkin,
        water_glasses: t.water_glasses, caffeine_mg: t.caffeine_mg, alcohol_drinks: t.alcohol_drinks,
        habits: t.habits.map((h) => ({ name: h.name, done: h.done })),
        wins: t.wins.map((w) => w.title),
        workouts: t.activities.filter((a) => allowed.has(a.source_id)).map((a) => ({ type: a.type, name: a.name, minutes: Math.round(a.duration_s / 60), miles: a.distance_m ? Math.round((a.distance_m / 1609.344) * 100) / 100 : null })),
        note: "Synced runs from sources that don't allow AI use (e.g. Strava) are shown on the dashboard but not shared here.",
      };
    }),
  );

  server.registerTool(
    "query_metric",
    {
      title: "Query a metric over time",
      description:
        "Daily values of one metric between two dates. Metrics: kcal, protein_g, carbs_g, fat_g (from meals); mood, energy, stress, sleep_quality, weight (daily average); " +
        "water, caffeine, alcohol (daily sum); habit:<name> (1/0); or any synced daily metric from an AI-allowed source (steps, sleep_min, hrv_ms, rhr_bpm, weight_kg…).",
      inputSchema: z.object({ metric: z.string().min(1).max(60), from: DATE, to: DATE }),
      annotations: { readOnlyHint: true },
    },
    wrap(async ({ metric, from, to }: { metric: string; from: string; to: string }) => {
      const series = new Map<string, number>();
      const add = (d: string, v: number, mode: "sum" | "avg", counts?: Map<string, number>) => {
        if (mode === "sum" || !counts) series.set(d, (series.get(d) ?? 0) + v);
        else {
          counts.set(d, (counts.get(d) ?? 0) + 1);
          series.set(d, (series.get(d) ?? 0) + v);
        }
      };
      if (["kcal", "protein_g", "carbs_g", "fat_g"].includes(metric)) {
        const rows = ok(await db().from("life_meals").select(`date,${metric}`).gte("date", from).lte("date", to));
        for (const r of rows as unknown as Record<string, number & string>[]) add(r.date, Number(r[metric] ?? 0), "sum");
      } else if (["mood", "energy", "stress", "sleep_quality", "weight", "water", "caffeine", "alcohol"].includes(metric)) {
        const avg = ["mood", "energy", "stress", "sleep_quality", "weight"].includes(metric);
        const counts = new Map<string, number>();
        const rows = ok(await db().from("life_entries").select("date,value").eq("kind", metric).eq("private", false).gte("date", from).lte("date", to));
        for (const r of rows) add(r.date, r.value ?? 1, avg ? "avg" : "sum", counts);
        if (avg) for (const [d, n] of counts) series.set(d, Math.round(((series.get(d) ?? 0) / n) * 10) / 10);
      } else if (metric.startsWith("habit:")) {
        const { data: h } = await db().from("life_habits").select("id").ilike("name", metric.slice(6)).maybeSingle();
        if (!h) throw new Error(`unknown habit ${metric.slice(6)}`);
        const rows = ok(await db().from("life_habit_checks").select("date,done").eq("habit_id", h.id).gte("date", from).lte("date", to));
        for (const r of rows) series.set(r.date, r.done ? 1 : 0);
      } else {
        const allowed = [...(await aiAllowedSources())];
        const rows = ok(await db().from("life_metrics_daily").select("date,value,unit,source_id").eq("metric", metric).in("source_id", allowed).gte("date", from).lte("date", to));
        for (const r of rows) series.set(r.date, r.value);
      }
      const values = [...series.values()];
      const days = [...series.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }));
      return {
        metric, from, to, days,
        summary: values.length
          ? { n: values.length, avg: Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10, min: Math.min(...values), max: Math.max(...values), total: Math.round(values.reduce((s, v) => s + v, 0) * 10) / 10 }
          : null,
      };
    }),
  );

  server.registerTool(
    "search_log",
    {
      title: "Search the log",
      description: "Full-text-ish search across notes, journal-style entries, meals, wins and people interactions. Use for questions like 'when did I last see Mike?'.",
      inputSchema: z.object({ q: z.string().min(2).max(100), limit: z.number().int().min(1).max(50).default(20) }),
      annotations: { readOnlyHint: true },
    },
    wrap(async ({ q, limit }: { q: string; limit: number }) => {
      const like = `%${q.replace(/[%_]/g, "")}%`;
      const [entries, meals, wins, people] = await Promise.all([
        db().from("life_entries").select("date,kind,value,text").eq("private", false).ilike("text", like).order("date", { ascending: false }).limit(limit),
        db().from("life_meals").select("date,meal_type,description,kcal").ilike("description", like).order("date", { ascending: false }).limit(limit),
        db().from("life_accomplishments").select("date,area,title").ilike("title", like).order("date", { ascending: false }).limit(limit),
        db().from("life_interactions").select("date,what,life_people!inner(name)").ilike("life_people.name", like).order("date", { ascending: false }).limit(limit),
      ]);
      return { entries: entries.data ?? [], meals: meals.data ?? [], wins: wins.data ?? [], people: people.data ?? [] };
    }),
  );

  server.registerTool(
    "undo_last",
    {
      title: "Undo the last log",
      description: "Delete the most recent manually-logged meal, entry, win, workout or expense from the last hour. Confirm with the user first.",
      inputSchema: z.object({}),
      annotations: { destructiveHint: true },
    },
    wrap(async () => (await undoLast()) ?? "Nothing logged in the last hour."),
  );

  server.registerTool(
    "whoami",
    { title: "Dashboard info", description: "Today's local date and timezone, for interpreting 'yesterday', 'this morning' etc.", inputSchema: z.object({}), annotations: { readOnlyHint: true } },
    wrap(async () => ({ today: localDate(), timezone: process.env.LIFE_TIMEZONE || "America/New_York", now: new Date().toISOString() })),
  );
}
