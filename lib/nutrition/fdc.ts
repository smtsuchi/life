import "server-only";

/**
 * USDA FoodData Central lookup, used to ground low-confidence estimates for
 * generic foods. Returns per-100g macros of the best Foundation / SR Legacy match.
 * https://fdc.nal.usda.gov/api-guide
 */
export type Per100g = { fdc_id: number; description: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number };

// Keyed by nutrientId (and the legacy nutrientNumber as a fallback).
const NUTRIENTS: Record<string, keyof Omit<Per100g, "fdc_id" | "description">> = {
  "1008": "kcal", "208": "kcal", // Energy (kcal)
  "2047": "kcal", "957": "kcal", // Energy (Atwater General Factors)
  "1003": "protein_g", "203": "protein_g",
  "1005": "carbs_g", "205": "carbs_g",
  "1004": "fat_g", "204": "fat_g",
  "1079": "fiber_g", "291": "fiber_g",
};

export async function searchFdc(query: string): Promise<Per100g | null> {
  const key = process.env.USDA_FDC_API_KEY;
  if (!key) return null;
  const res = await fetch("https://api.nal.usda.gov/fdc/v1/foods/search?api_key=" + encodeURIComponent(key), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, dataType: ["Foundation", "SR Legacy"], pageSize: 3 }),
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json()) as { foods?: { fdcId: number; description: string; foodNutrients: { nutrientNumber?: string; nutrientId?: number; value?: number }[] }[] };
  const food = body.foods?.[0];
  if (!food) return null;
  const out: Per100g = { fdc_id: food.fdcId, description: food.description, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 };
  for (const n of food.foodNutrients) {
    const k = NUTRIENTS[String(n.nutrientId ?? "")] ?? NUTRIENTS[String(n.nutrientNumber ?? "")];
    if (k && typeof n.value === "number" && !(k === "kcal" && out.kcal)) out[k] = n.value;
  }
  return out.kcal ? out : null;
}
