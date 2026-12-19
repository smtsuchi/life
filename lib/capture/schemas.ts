import { z } from "zod";

/** Where a record came from. */
export const Channel = z.enum(["mcp", "shortcut", "web", "email", "api"]);
export type Channel = z.infer<typeof Channel>;

const when = z.iso.datetime({ offset: true }).optional().describe("ISO 8601 timestamp with offset; defaults to now");
const nn = z.number().finite().min(0);

export const MealItem = z.object({
  name: z.string().min(1).max(200),
  qty: z.number().finite().positive().optional(),
  unit: z.string().max(40).optional(),
  grams: nn.optional().describe("Estimated edible weight in grams"),
  kcal: nn,
  protein_g: nn,
  carbs_g: nn,
  fat_g: nn,
  fiber_g: nn.optional(),
  fdc_id: z.number().int().optional(),
  barcode: z.string().max(32).optional(),
});
export type MealItem = z.infer<typeof MealItem>;

export const MealType = z.enum(["breakfast", "lunch", "dinner", "snack", "drink"]);

export const MealInput = z.object({
  description: z.string().min(1).max(2000).describe("What was eaten, in the user's own words"),
  items: z.array(MealItem).min(1).max(40),
  meal_type: MealType.optional(),
  eaten_at: when,
  confidence: z.number().min(0).max(1).optional(),
});
export type MealInput = z.infer<typeof MealInput>;

export const ENTRY_KINDS = [
  "mood", "energy", "stress", "sleep_quality", "water", "caffeine", "alcohol", "weight", "symptom",
  "injury", "supplement", "meditation", "note", "gratitude", "intention", "sick", "screen_time", "reading",
] as const;
export const EntryKind = z.enum(ENTRY_KINDS);

/** Default unit per kind, so callers can omit it. */
export const ENTRY_UNITS: Partial<Record<(typeof ENTRY_KINDS)[number], string>> = {
  mood: "1-10", energy: "1-10", stress: "1-10", sleep_quality: "1-10",
  water: "glass", caffeine: "mg", alcohol: "drink", weight: "lb", meditation: "min", screen_time: "min", reading: "min",
};

export const EntryInput = z.object({
  kind: EntryKind,
  value: z.number().finite().optional(),
  unit: z.string().max(20).optional(),
  text: z.string().max(4000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  private: z.boolean().optional(),
  at: when,
});
export type EntryInput = z.infer<typeof EntryInput>;

const score = z.number().int().min(1).max(10);
export const CheckinInput = z.object({
  mood: score,
  energy: score.optional(),
  stress: score.optional(),
  note: z.string().max(2000).optional(),
  gratitude: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  at: when,
});
export type CheckinInput = z.infer<typeof CheckinInput>;

export const HabitInput = z.object({
  habit: z.string().min(1).max(80).describe("Habit name; matched case-insensitively"),
  done: z.boolean().default(true),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("YYYY-MM-DD local date; defaults to today"),
  create: z.boolean().default(false).describe("Create the habit if it doesn't exist yet"),
  note: z.string().max(500).optional(),
});
export type HabitInput = z.infer<typeof HabitInput>;

export const AREAS = ["health", "fitness", "career", "money", "relationships", "fun", "growth", "life"] as const;
export const Area = z.enum(AREAS);

export const WinInput = z.object({
  title: z.string().min(1).max(300),
  area: Area.default("life"),
  impact: z.string().max(2000).optional(),
  link: z.string().url().max(500).optional(),
  is_first: z.boolean().optional().describe("A first-ever for 2027"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type WinInput = z.infer<typeof WinInput>;

export const WorkInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  hours: z.number().min(0).max(24).optional(),
  focus_rating: score.optional(),
  highlights: z.string().max(4000).optional(),
  blockers: z.string().max(2000).optional(),
  pto: z.boolean().optional(),
});
export type WorkInput = z.infer<typeof WorkInput>;

export const WORKOUT_TYPES = ["run", "trail_run", "ride", "walk", "hike", "strength", "yoga", "mobility", "swim", "climb", "sport", "other"] as const;
export const WorkoutInput = z.object({
  type: z.enum(WORKOUT_TYPES),
  name: z.string().max(200).optional(),
  start: when,
  duration_min: z.number().positive().max(1440),
  distance_mi: nn.optional(),
  perceived_effort: score.optional(),
  notes: z.string().max(2000).optional(),
  sets: z
    .array(
      z.object({
        exercise: z.string().min(1).max(120),
        reps: z.number().int().min(0).max(1000).optional(),
        weight: nn.optional(),
        unit: z.enum(["lb", "kg"]).default("lb"),
        rpe: z.number().min(1).max(10).optional(),
      }),
    )
    .max(200)
    .optional(),
});
export type WorkoutInput = z.infer<typeof WorkoutInput>;

export const ExpenseInput = z.object({
  amount: z.number().positive().max(1_000_000).describe("Amount spent, positive"),
  merchant: z.string().min(1).max(200),
  note: z.string().max(1000).optional(),
  paid_with: z.enum(["cash", "venmo", "zelle", "other"]).default("cash"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type ExpenseInput = z.infer<typeof ExpenseInput>;

export const PersonInput = z.object({
  names: z.array(z.string().min(1).max(80)).min(1).max(20),
  what: z.string().max(500).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type PersonInput = z.infer<typeof PersonInput>;

export const MediaInput = z.object({
  kind: z.enum(["book", "movie", "show", "game", "podcast", "album"]),
  title: z.string().min(1).max(300),
  creator: z.string().max(200).optional(),
  status: z.enum(["want", "in_progress", "done", "dropped"]).default("done"),
  rating: score.optional(),
  notes: z.string().max(2000).optional(),
});
export type MediaInput = z.infer<typeof MediaInput>;
