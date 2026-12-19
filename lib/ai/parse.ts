import "server-only";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AiRefusal, baseParams, claude, MODEL } from "./claude";
import { searchFdc } from "../nutrition/fdc";
import { db } from "../db";
import { timezone } from "../env";
import type { MealInput } from "../capture/schemas";

// Loose schemas for model output. Everything is re-validated by the strict
// capture schemas (lib/capture/schemas.ts) before it touches the database.

const AiItem = z.object({
  name: z.string(),
  qty: z.number().nullable(),
  unit: z.string().nullable(),
  grams: z.number().nullable().describe("Estimated edible weight in grams"),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  fiber_g: z.number().nullable(),
  generic: z.boolean().describe("True for a plain whole food (banana, white rice, chicken breast) a nutrition database lists; false for branded/restaurant/mixed dishes"),
  usda_query: z.string().nullable().describe("Short USDA search term for generic foods, e.g. 'banana raw'"),
  confidence: z.number().describe("0-1 confidence in this item's estimate"),
});

const AiMeal = z.object({
  description: z.string().describe("Cleaned-up one-line description of the meal"),
  meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "drink"]).nullable(),
  items: z.array(AiItem),
  confidence: z.number(),
});

const now = () => new Date().toLocaleString("en-US", { timeZone: timezone(), dateStyle: "full", timeStyle: "short" });

async function savedMealsContext(): Promise<string> {
  const { data } = await db().from("life_saved_meals").select("name,items").order("uses", { ascending: false }).limit(30);
  if (!data?.length) return "";
  return "\n\nThe user's usual meals (use these exact items when they refer to one):\n" + data.map((m) => `- ${m.name}: ${JSON.stringify(m.items)}`).join("\n");
}

const MEAL_SYSTEM = `You log meals for a nutrition tracker. Turn the user's description (and photo, if any) into individual food items with realistic portion estimates and macros.
- Prefer typical US portions and known restaurant/chain nutrition (Chipotle, Sweetgreen, Starbucks...) when a place is named.
- Split composite meals into their components when that makes estimates better (a burrito bowl -> chicken, rice, beans, salsa, guac...).
- Respect modifiers: "double chicken", "no rice", "light dressing", "half".
- Don't invent foods that weren't mentioned or visible. If something is ambiguous, pick the most likely option and lower confidence.`;

export type ParsedMeal = MealInput & { parse_model: string };

/** Natural language (+ optional photo) -> structured meal, grounded with USDA where useful. */
export async function parseMeal(text: string, photo?: { data: string; media_type: "image/jpeg" | "image/png" | "image/webp" }): Promise<ParsedMeal> {
  const content: Array<{ type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: "image/jpeg" | "image/png" | "image/webp"; data: string } }> = [];
  if (photo) content.push({ type: "image", source: { type: "base64", ...photo } });
  content.push({ type: "text", text: `Current time: ${now()}\n\nMeal: ${text || "(see photo)"}` });

  const res = await claude().beta.messages.parse({
    ...baseParams,
    system: MEAL_SYSTEM + (await savedMealsContext()),
    messages: [{ role: "user", content }],
    output_config: { ...baseParams.output_config, format: betaZodOutputFormat(AiMeal) },
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) throw new AiRefusal("Could not parse that meal");
  const meal = res.parsed_output;

  // Ground low-confidence generic items in USDA data (per-100g x estimated grams).
  const items = await Promise.all(
    meal.items.map(async (i) => {
      const base = {
        name: i.name, qty: i.qty ?? undefined, unit: i.unit ?? undefined, grams: i.grams ?? undefined,
        kcal: Math.max(0, i.kcal), protein_g: Math.max(0, i.protein_g), carbs_g: Math.max(0, i.carbs_g), fat_g: Math.max(0, i.fat_g),
        fiber_g: i.fiber_g != null ? Math.max(0, i.fiber_g) : undefined,
      };
      if (!(i.generic && i.usda_query && i.grams && i.confidence < 0.75)) return base;
      const f = await searchFdc(i.usda_query);
      if (!f) return base;
      const k = i.grams / 100;
      const r = (n: number) => Math.round(n * k * 10) / 10;
      return { ...base, kcal: r(f.kcal), protein_g: r(f.protein_g), carbs_g: r(f.carbs_g), fat_g: r(f.fat_g), fiber_g: r(f.fiber_g), fdc_id: f.fdc_id };
    }),
  );

  return {
    description: text?.trim() || meal.description,
    meal_type: meal.meal_type ?? undefined,
    items,
    confidence: Math.min(1, Math.max(0, meal.confidence)),
    parse_model: res.model ?? MODEL,
  };
}

// ───────────── Free text -> many records ─────────────

const AiLog = z.object({
  meals: z.array(z.object({ text: z.string().describe("The meal as the user described it") })),
  entries: z.array(
    z.object({
      kind: z.enum(["mood", "energy", "stress", "sleep_quality", "water", "caffeine", "alcohol", "weight", "symptom", "injury", "supplement", "meditation", "note", "gratitude", "intention", "sick", "screen_time", "reading"]),
      value: z.number().nullable().describe("mood/energy/stress/sleep_quality 1-10; water in glasses; caffeine in mg; alcohol in drinks; weight in lb; minutes for meditation/screen_time/reading"),
      text: z.string().nullable(),
    }),
  ),
  habits: z.array(z.object({ habit: z.string(), done: z.boolean() })),
  wins: z.array(z.object({ title: z.string(), area: z.enum(["health", "fitness", "career", "money", "relationships", "fun", "growth", "life"]) })),
  workouts: z.array(
    z.object({
      type: z.enum(["run", "trail_run", "ride", "walk", "hike", "strength", "yoga", "mobility", "swim", "climb", "sport", "other"]),
      duration_min: z.number(),
      distance_mi: z.number().nullable(),
      notes: z.string().nullable(),
    }),
  ),
  expenses: z.array(z.object({ amount: z.number(), merchant: z.string(), paid_with: z.enum(["cash", "venmo", "zelle", "other"]) })),
  people: z.array(z.object({ names: z.array(z.string()), what: z.string().nullable() })),
  work: z.object({ hours: z.number().nullable(), highlights: z.string().nullable(), blockers: z.string().nullable() }).nullable(),
  unhandled: z.string().nullable().describe("Anything that didn't fit a category, verbatim"),
});
export type AiLog = z.infer<typeof AiLog>;

const TEXT_SYSTEM = `You split a quick personal log message into structured records for a life tracker.
- One message can contain several things: "ran 5 easy, mood 8, had a bagel" = a workout, a mood entry and a meal.
- Only log what the user actually said they did or felt. Never invent values.
- Meals: pass the food description through as text; a separate step estimates nutrition.
- Workouts here are only ones the user explicitly logs; most runs sync automatically, so skip vague mentions like "went for my run" unless distance or duration is given.
- Cash/Venmo spending goes in expenses (card purchases sync from the bank; skip them unless the user says cash/Venmo/Zelle).
- Use "habits" for yes/no routines (stretching, vitamins, flossing, reading 20 min).
- Leave arrays empty when nothing applies.`;

export async function parseFreeText(text: string, knownHabits: string[]): Promise<AiLog> {
  const res = await claude().beta.messages.parse({
    ...baseParams,
    system: TEXT_SYSTEM + (knownHabits.length ? `\n\nThe user's habits (match to these names): ${knownHabits.join(", ")}` : ""),
    messages: [{ role: "user", content: `Current time: ${now()}\n\n${text}` }],
    output_config: { ...baseParams.output_config, format: betaZodOutputFormat(AiLog) },
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) throw new AiRefusal("Could not parse that message");
  return res.parsed_output;
}
