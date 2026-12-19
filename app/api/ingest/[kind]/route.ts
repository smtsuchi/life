import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiKey } from "@/lib/auth";
import { HttpError, json, readJson, route } from "@/lib/http";
import {
  checkHabit, logCheckin, logEntry, logExpense, logMeal, logMedia, logPeople, logWin, logWork, logWorkout, undoLast,
} from "@/lib/capture";
import { captureText } from "@/lib/capture/freetext";
import { getToday } from "@/lib/capture/today";
import { MealInput } from "@/lib/capture/schemas";
import { parseMeal } from "@/lib/ai/parse";
import { AiRefusal } from "@/lib/ai/claude";

/**
 * Quick-capture REST API for iOS Shortcuts, NFC tags, scripts, the email worker.
 *   POST /api/ingest/{meal|entry|checkin|habit|win|work|workout|expense|people|media|text|undo}
 *   GET  /api/ingest/today      (compact summary for widgets)
 * Auth: Authorization: Bearer <ingest key>   (create keys under Settings → API keys)
 * Every response includes `speech`, a one-line confirmation a Shortcut can speak or show.
 */

const channelOf = (req: Request) => (req.headers.get("x-life-channel") === "email" ? "email" : req.headers.get("x-life-channel") === "api" ? "api" : "shortcut") as "shortcut" | "email" | "api";

const MealText = z.object({
  text: z.string().max(2000).default(""),
  photo: z.string().max(8_000_000).optional().describe("base64 image, no data: prefix"),
  photo_type: z.enum(["image/jpeg", "image/png", "image/webp"]).default("image/jpeg"),
  eaten_at: z.iso.datetime({ offset: true }).optional(),
  meal_type: MealInput.shape.meal_type,
});

const fmtFood = (d: { kcal: number; protein_g: number }, t: { kcal: number; protein_g: number }) =>
  `Today ${Math.round(d.kcal)}/${t.kcal} kcal, ${Math.round(d.protein_g)}/${t.protein_g}g protein`;

export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/ingest/[kind]">) => {
  const { kind } = await ctx.params;
  await requireApiKey(req, "ingest");
  const body = (await readJson(req)) as Record<string, unknown>;
  const channel = channelOf(req);

  try {
    switch (kind) {
      case "meal": {
        // Structured items given -> store as-is. Otherwise Claude parses text/photo.
        if (Array.isArray(body.items)) {
          const { meal, day } = await logMeal(MealInput.parse(body), { channel });
          const { targets } = await getToday(meal.date);
          return json({ meal, day, speech: `Logged ${Math.round(meal.kcal)} kcal. ${fmtFood(day, targets)}.` }, 201);
        }
        const m = MealText.parse(body);
        if (!m.text.trim() && !m.photo) throw new HttpError(400, "text_or_photo_required");
        const parsed = await parseMeal(m.text, m.photo ? { data: m.photo, media_type: m.photo_type } : undefined);
        const { meal, day } = await logMeal(
          { ...parsed, eaten_at: m.eaten_at, meal_type: m.meal_type ?? parsed.meal_type },
          { channel, parse_model: parsed.parse_model },
        );
        const { targets } = await getToday(meal.date);
        return json(
          { meal, items: parsed.items, day, speech: `Logged ${meal.meal_type}: ${Math.round(meal.kcal)} kcal, ${Math.round(meal.protein_g)}g protein. ${fmtFood(day, targets)}.` },
          201,
        );
      }
      case "entry": {
        const e = await logEntry(body as never, channel);
        return json({ entry: e, speech: `Logged ${e.kind}${e.value != null ? ` ${e.value}` : ""}.` }, 201);
      }
      case "checkin": {
        const rows = await logCheckin(body as never, channel);
        return json({ entries: rows, speech: "Check-in saved." }, 201);
      }
      case "habit": {
        const h = await checkHabit(body as never);
        return json({ ...h, speech: `${h.habit} ${h.done ? "done" : "unchecked"}.` }, 201);
      }
      case "win": {
        const w = await logWin(body as never);
        return json({ win: w, speech: "Win logged. Nice." }, 201);
      }
      case "work": {
        const w = await logWork(body as never);
        return json({ work: w, speech: "Work log updated." }, 201);
      }
      case "workout": {
        const w = await logWorkout(body as never);
        return json({ workout: w, speech: `Logged ${w.type}, ${Math.round(w.duration_s / 60)} minutes.` }, 201);
      }
      case "expense": {
        const x = await logExpense(body as never);
        return json({ expense: x, speech: `Logged $${Math.abs(x.amount)} at ${x.merchant}.` }, 201);
      }
      case "people": {
        const p = await logPeople(body as never);
        return json({ ...p, speech: `Logged time with ${p.people.join(", ")}.` }, 201);
      }
      case "media": {
        const m = await logMedia(body as never);
        return json({ media: m, speech: `Logged ${m.title}.` }, 201);
      }
      case "text": {
        const text = z.object({ text: z.string().min(1).max(4000) }).parse(body).text;
        const r = await captureText(text, channel);
        const speech = r.saved.length
          ? `Logged ${r.saved.map((s) => s.summary).join("; ")}.${r.failed.length ? ` ${r.failed.length} item(s) failed.` : ""}`
          : "Nothing to log in that.";
        return json({ ...r, speech }, r.saved.length ? 201 : 200);
      }
      case "undo": {
        const u = await undoLast();
        const noun: Record<string, string> = { meals: "meal", entries: "entry", accomplishments: "win", activities: "workout", transactions: "expense" };
        return json({ undone: u, speech: u ? `Removed the last ${noun[u.table] ?? "item"}.` : "Nothing recent to undo." });
      }
      default:
        throw new HttpError(404, "unknown_kind");
    }
  } catch (e) {
    if (e instanceof AiRefusal) throw new HttpError(422, "unparseable", e.message);
    throw e;
  }
});

export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/ingest/[kind]">) => {
  await connection();
  const { kind } = await ctx.params;
  if (kind !== "today") throw new HttpError(404, "unknown_kind");
  await requireApiKey(req, "read");
  const t = await getToday();
  return json({
    date: t.date,
    kcal: Math.round(t.food.kcal), kcal_target: t.targets.kcal,
    protein_g: Math.round(t.food.protein_g), protein_target: t.targets.protein_g,
    water: t.water_glasses, water_target: t.targets.water_glasses,
    habits_done: t.habits.filter((h) => h.done).length, habits_total: t.habits.length,
    checkin_done: t.checkin.done,
    miles: Math.round((t.activities.reduce((s, a) => s + (a.distance_m ?? 0), 0) / 1609.344) * 10) / 10,
    steps: t.metrics.steps ?? null,
  });
});
