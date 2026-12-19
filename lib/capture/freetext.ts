import "server-only";
import { db } from "../db";
import { parseFreeText, parseMeal } from "../ai/parse";
import { checkHabit, logEntry, logExpense, logMeal, logPeople, logWin, logWork, logWorkout } from "./index";
import type { Channel } from "./schemas";

/**
 * "ran 5 easy, mood 8, had a bagel, $12 cash for lunch" -> several typed records.
 * Each record is written independently so one bad item doesn't lose the rest.
 */
export async function captureText(text: string, channel: Channel) {
  const { data: habits } = await db().from("life_habits").select("name").eq("active", true);
  const log = await parseFreeText(text, (habits ?? []).map((h) => h.name));
  const saved: { type: string; summary: string }[] = [];
  const failed: { type: string; error: string }[] = [];

  const run = async (type: string, fn: () => Promise<string>) => {
    try {
      saved.push({ type, summary: await fn() });
    } catch (e) {
      failed.push({ type, error: e instanceof Error ? e.message : String(e) });
    }
  };

  for (const m of log.meals)
    await run("meal", async () => {
      const parsed = await parseMeal(m.text);
      const { meal } = await logMeal(parsed, { channel, parse_model: parsed.parse_model });
      return `${parsed.description}: ${Math.round(meal.kcal)} kcal, ${Math.round(meal.protein_g)}g protein`;
    });
  for (const e of log.entries)
    await run("entry", async () => {
      const r = await logEntry({ kind: e.kind, value: e.value ?? undefined, text: e.text ?? undefined }, channel);
      return `${r.kind}${r.value != null ? ` ${r.value}${r.unit ? " " + r.unit : ""}` : ""}${r.text ? `: ${r.text}` : ""}`;
    });
  for (const h of log.habits)
    await run("habit", async () => {
      const r = await checkHabit({ habit: h.habit, done: h.done, create: false });
      return `${r.habit} ${r.done ? "✓" : "✗"}`;
    });
  for (const w of log.wins) await run("win", async () => (await logWin({ title: w.title, area: w.area })).title);
  for (const w of log.workouts)
    await run("workout", async () => {
      const r = await logWorkout({ type: w.type, duration_min: w.duration_min, distance_mi: w.distance_mi ?? undefined, notes: w.notes ?? undefined });
      return `${r.type} ${Math.round(r.duration_s / 60)} min`;
    });
  for (const x of log.expenses)
    await run("expense", async () => {
      const r = await logExpense({ amount: x.amount, merchant: x.merchant, paid_with: x.paid_with });
      return `$${Math.abs(r.amount)} ${r.merchant}`;
    });
  for (const p of log.people)
    await run("people", async () => (await logPeople({ names: p.names, what: p.what ?? undefined })).people.join(", "));
  if (log.work && (log.work.hours != null || log.work.highlights || log.work.blockers))
    await run("work", async () => {
      await logWork({ hours: log.work!.hours ?? undefined, highlights: log.work!.highlights ?? undefined, blockers: log.work!.blockers ?? undefined });
      return "work log updated";
    });
  if (log.unhandled)
    await run("note", async () => {
      await logEntry({ kind: "note", text: log.unhandled! }, channel);
      return `note: ${log.unhandled}`;
    });

  return { saved, failed };
}
