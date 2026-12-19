import "server-only";
import { db, exec, ok } from "../db";
import { randomToken } from "../crypto";
import { localDate, parseWhen } from "../time";
import { HttpError } from "../http";
import {
  CheckinInput, ENTRY_UNITS, EntryInput, ExpenseInput, HabitInput, MealInput, MediaInput,
  PersonInput, WinInput, WorkInput, WorkoutInput, type Channel,
} from "./schemas";

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const LB = 0.45359237;
const MI = 1609.344;

// ───────────── Meals ─────────────

export type MealExtras = { channel: Channel; photo_path?: string; parse_model?: string };

export async function logMeal(input: MealInput, extras: MealExtras) {
  const m = MealInput.parse(input);
  const at = parseWhen(m.eaten_at);
  const sum = (k: "kcal" | "protein_g" | "carbs_g" | "fat_g" | "fiber_g") =>
    round(m.items.reduce((s, i) => s + (i[k] ?? 0), 0));
  const meal = ok(
    await db()
      .from("life_meals")
      .insert({
        eaten_at: at.toISOString(),
        date: localDate(at),
        meal_type: m.meal_type ?? guessMealType(at),
        description: m.description,
        kcal: sum("kcal"), protein_g: sum("protein_g"), carbs_g: sum("carbs_g"), fat_g: sum("fat_g"), fiber_g: sum("fiber_g"),
        confidence: m.confidence ?? null,
        channel: extras.channel,
        photo_path: extras.photo_path ?? null,
        parse_model: extras.parse_model ?? null,
      })
      .select("id,date,meal_type,kcal,protein_g,carbs_g,fat_g")
      .single(),
  );
  exec(
    await db()
      .from("life_meal_items")
      .insert(
        m.items.map((i) => ({
          meal_id: meal.id, name: i.name, qty: i.qty ?? null, unit: i.unit ?? (i.grams ? "g" : null),
          kcal: i.kcal, protein_g: i.protein_g, carbs_g: i.carbs_g, fat_g: i.fat_g, fiber_g: i.fiber_g ?? null,
          fdc_id: i.fdc_id ?? null, barcode: i.barcode ?? null,
        })),
      ),
  );
  return { meal, day: await foodTotals(meal.date) };
}

function guessMealType(at: Date): "breakfast" | "lunch" | "dinner" | "snack" {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: process.env.LIFE_TIMEZONE || "America/New_York" }).format(at));
  if (h >= 5 && h < 11) return "breakfast";
  if (h >= 11 && h < 15) return "lunch";
  if (h >= 17 && h < 22) return "dinner";
  return "snack";
}

export async function foodTotals(date: string) {
  const rows = ok(await db().from("life_meals").select("kcal,protein_g,carbs_g,fat_g,fiber_g").eq("date", date)) ?? [];
  const t = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, meals: rows.length };
  for (const r of rows) for (const k of ["kcal", "protein_g", "carbs_g", "fat_g", "fiber_g"] as const) t[k] += r[k] ?? 0;
  for (const k of ["kcal", "protein_g", "carbs_g", "fat_g", "fiber_g"] as const) t[k] = round(t[k]);
  return t;
}

// ───────────── Generic entries ─────────────

export async function logEntry(input: EntryInput, channel: Channel) {
  const e = EntryInput.parse(input);
  const at = parseWhen(e.at);
  let value = e.value ?? null;
  let unit = e.unit ?? ENTRY_UNITS[e.kind] ?? null;
  // Canonical units: body weight is stored in kg whatever the caller sent.
  if (e.kind === "weight" && value != null && unit?.toLowerCase().startsWith("lb")) {
    value = Math.round(value * 0.45359237 * 100) / 100;
    unit = "kg";
  }
  return ok(
    await db()
      .from("life_entries")
      .insert({
        kind: e.kind, occurred_at: at.toISOString(), date: localDate(at),
        value, unit,
        text: e.text ?? null, tags: e.tags ?? [], private: e.private ?? false, channel,
      })
      .select("id,kind,date,value,unit,text")
      .single(),
  );
}

export async function logCheckin(input: CheckinInput, channel: Channel) {
  const c = CheckinInput.parse(input);
  const base = { at: c.at, tags: c.tags };
  const out = [await logEntry({ kind: "mood", value: c.mood, text: c.note, ...base }, channel)];
  if (c.energy != null) out.push(await logEntry({ kind: "energy", value: c.energy, ...base }, channel));
  if (c.stress != null) out.push(await logEntry({ kind: "stress", value: c.stress, ...base }, channel));
  if (c.gratitude) out.push(await logEntry({ kind: "gratitude", text: c.gratitude, ...base }, channel));
  return out;
}

// ───────────── Habits ─────────────

export async function checkHabit(input: HabitInput) {
  const h = HabitInput.parse(input);
  const name = h.habit.trim();
  let { data: habit } = await db().from("life_habits").select("id,name").ilike("name", name).maybeSingle();
  if (!habit) {
    if (!h.create) {
      const all = ok(await db().from("life_habits").select("name").eq("active", true)) ?? [];
      throw new HttpError(404, "unknown_habit", `No habit "${name}". Existing: ${all.map((x) => x.name).join(", ") || "none"}. Pass create=true to add it.`);
    }
    habit = ok(await db().from("life_habits").insert({ name }).select("id,name").single());
  }
  const date = h.date ?? localDate();
  exec(
    await db()
      .from("life_habit_checks")
      .upsert({ habit_id: habit!.id, date, done: h.done, note: h.note ?? null, checked_at: new Date().toISOString() }),
  );
  return { habit: habit!.name, date, done: h.done };
}

// ───────────── Wins, work ─────────────

export async function logWin(input: WinInput) {
  const w = WinInput.parse(input);
  return ok(
    await db()
      .from("life_accomplishments")
      .insert({ date: w.date ?? localDate(), area: w.area, title: w.title, impact: w.impact ?? null, link: w.link ?? null, is_first: w.is_first ?? false })
      .select("id,date,area,title")
      .single(),
  );
}

export async function logWork(input: WorkInput) {
  const w = WorkInput.parse(input);
  const date = w.date ?? localDate();
  const { data: prev } = await db().from("life_work_log").select("*").eq("date", date).maybeSingle();
  // Highlights append rather than overwrite, so several small logs in a day add up.
  const join = (a?: string | null, b?: string) => (a && b ? `${a}\n${b}` : b ?? a ?? null);
  return ok(
    await db()
      .from("life_work_log")
      .upsert({
        date,
        hours: w.hours ?? prev?.hours ?? null,
        focus_rating: w.focus_rating ?? prev?.focus_rating ?? null,
        highlights: join(prev?.highlights, w.highlights),
        blockers: join(prev?.blockers, w.blockers),
        pto: w.pto ?? prev?.pto ?? false,
        updated_at: new Date().toISOString(),
      })
      .select("*")
      .single(),
  );
}

// ───────────── Manual workouts ─────────────

export async function logWorkout(input: WorkoutInput) {
  const w = WorkoutInput.parse(input);
  const start = parseWhen(w.start);
  const act = ok(
    await db()
      .from("life_activities")
      .insert({
        source_id: "manual", source_ref: `m_${randomToken(9)}`, type: w.type, name: w.name ?? null,
        start_at: start.toISOString(), date: localDate(start), duration_s: Math.round(w.duration_min * 60),
        distance_m: w.distance_mi != null ? round(w.distance_mi * MI, 0) : null,
        perceived_effort: w.perceived_effort ?? null, notes: w.notes ?? null,
      })
      .select("id,type,date,duration_s,distance_m")
      .single(),
  );
  if (w.sets?.length) {
    const counter = new Map<string, number>();
    exec(
      await db()
        .from("life_strength_sets")
        .insert(
          w.sets.map((s) => {
            const n = (counter.get(s.exercise) ?? 0) + 1;
            counter.set(s.exercise, n);
            return {
              activity_id: act.id, exercise: s.exercise, set_index: n, reps: s.reps ?? null, rpe: s.rpe ?? null,
              weight_kg: s.weight != null ? round(s.unit === "lb" ? s.weight * LB : s.weight, 2) : null,
            };
          }),
        ),
    );
  }
  return { ...act, sets: w.sets?.length ?? 0 };
}

// ───────────── Cash / P2P expenses ─────────────

export async function logExpense(input: ExpenseInput) {
  const e = ExpenseInput.parse(input);
  const acct = ok(await db().from("life_accounts").select("id").eq("source_id", "manual").eq("source_ref", "cash").single());
  return ok(
    await db()
      .from("life_transactions")
      .insert({
        account_id: acct.id, posted_on: e.date ?? localDate(), amount: -e.amount,
        description_raw: e.merchant, merchant: e.merchant, note: e.note ?? null, tags: [e.paid_with],
      })
      .select("id,posted_on,amount,merchant")
      .single(),
  );
}

// ───────────── People, media ─────────────

export async function logPeople(input: PersonInput) {
  const p = PersonInput.parse(input);
  const date = p.date ?? localDate();
  const out: string[] = [];
  for (const raw of p.names) {
    const name = raw.trim();
    let { data: person } = await db().from("life_people").select("id,name").ilike("name", name).maybeSingle();
    if (!person) person = ok(await db().from("life_people").insert({ name }).select("id,name").single());
    exec(await db().from("life_interactions").insert({ person_id: person!.id, date, what: p.what ?? null }));
    out.push(person!.name);
  }
  return { date, people: out };
}

export async function logMedia(input: MediaInput) {
  const m = MediaInput.parse(input);
  const today = localDate();
  return ok(
    await db()
      .from("life_media")
      .insert({
        kind: m.kind, title: m.title, creator: m.creator ?? null, status: m.status, rating: m.rating ?? null, notes: m.notes ?? null,
        started_on: m.status === "in_progress" ? today : null,
        finished_on: m.status === "done" ? today : null,
        source_id: "manual",
      })
      .select("id,kind,title,status")
      .single(),
  );
}

// ───────────── Undo ─────────────

type Undoable = "life_meals" | "life_entries" | "life_accomplishments" | "life_activities" | "life_transactions";

/** Delete the most recent manually-captured record across the capture tables (within 1 hour). */
export async function undoLast() {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const candidates: { table: Undoable; id: number; created: string }[] = [];
  const pick = async (table: Undoable, tsCol: string, filter?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = db().from(table).select(`id,${tsCol}`).gte(tsCol, since).order(tsCol, { ascending: false }).limit(1);
    if (filter) q = filter(q);
    const { data } = await q;
    const row = data?.[0] as Record<string, unknown> | undefined;
    if (row) candidates.push({ table, id: row.id as number, created: row[tsCol] as string });
  };
  await Promise.all([
    pick("life_meals", "created_at"),
    pick("life_entries", "created_at"),
    pick("life_accomplishments", "created_at"),
    pick("life_activities", "updated_at", (q) => q.eq("source_id", "manual")),
    pick("life_transactions", "created_at", (q) => q.is("source_ref", null)),
  ]);
  const last = candidates.sort((a, b) => b.created.localeCompare(a.created))[0];
  if (!last) return null;
  exec(await db().from(last.table).delete().eq("id", last.id));
  return { table: last.table.replace("life_", ""), id: last.id };
}
