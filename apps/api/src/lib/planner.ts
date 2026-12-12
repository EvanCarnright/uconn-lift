import { add, type Macros, ZERO } from "./macros.js";

export interface FoodOption extends Macros {
  id: number;
  name: string;
}

export interface PlanLine {
  id: number;
  name: string;
  servings: number;
}

export interface PlanOptions {
  maxItems?: number;
  maxServingsPerItem?: number;
  /** how much each macro matters when we're off target */
  weights?: Partial<Record<keyof Macros, number>>;
  /** extra cost per serving of low-protein food, so desserts only show up when nothing else fits */
  junkPenalty?: number;
}

// "junk" for planning = barely any protein and a lot of the calories from fat
// (cookies, fries, garlic bread). Plain carbs like rice and pasta are fine for lifters.
const LOW_PROTEIN_DENSITY = 3; // grams of protein per 100 kcal
const HIGH_FAT_SHARE = 0.35;

const DEFAULT_WEIGHTS: Record<keyof Macros, number> = {
  calories: 1,
  protein: 3, // being short on protein is the thing lifters care about most
  carbs: 0.6,
  fat: 0.6,
};

/**
 * Score how far `got` is from `target`. Each macro's error is relative to its
 * target so grams and calories are on the same scale. Going over is punished
 * a bit more than coming in under, except for protein.
 */
export function distance(got: Macros, target: Macros, weights = DEFAULT_WEIGHTS): number {
  let total = 0;
  for (const key of ["calories", "protein", "carbs", "fat"] as const) {
    const t = Math.max(target[key], 1);
    let err = (got[key] - t) / t;
    if (err > 0 && key !== "protein") err *= 1.5;
    total += weights[key] * err * err;
  }
  return total;
}

/**
 * Build a plate from today's menu that gets close to the target macros.
 *
 * Greedy local search: start empty, and keep adding the half serving that
 * lowers the distance the most. Stop when nothing helps. Then try removing
 * half servings in case an early pick stopped making sense. Menus are a few
 * dozen items, so this runs in well under a millisecond and gives sensible
 * plates without needing an LP solver.
 */
export function buildPlate(options: FoodOption[], target: Macros, opts: PlanOptions = {}): {
  lines: PlanLine[];
  totals: Macros;
  score: number;
} {
  const maxItems = opts.maxItems ?? 5;
  const maxServings = opts.maxServingsPerItem ?? 2;
  const weights = { ...DEFAULT_WEIGHTS, ...opts.weights };
  const junkPenalty = opts.junkPenalty ?? 0.06;
  const step = 0.5;
  const isJunk = (o: FoodOption) =>
    o.calories > 0 && (o.protein / o.calories) * 100 < LOW_PROTEIN_DENSITY && (o.fat * 9) / o.calories > HIGH_FAT_SHARE;

  const servings = new Map<number, number>();
  const byId = new Map(options.map((o) => [o.id, o]));
  let totals: Macros = { ...ZERO };
  let score = distance(totals, target, weights);

  let penalty = 0;
  const tryChange = (id: number, delta: number) => {
    const food = byId.get(id)!;
    const next = add(totals, food, delta);
    const extra = isJunk(food) ? junkPenalty * (delta / step) : 0;
    return distance(next, target, weights) + penalty + extra;
  };

  for (let iter = 0; iter < 60; iter++) {
    let best: { id: number; delta: number; score: number } | null = null;

    for (const o of options) {
      const cur = servings.get(o.id) ?? 0;
      if (cur + step > maxServings) continue;
      if (cur === 0 && servings.size >= maxItems) continue;
      const s = tryChange(o.id, step);
      if (s < score - 1e-9 && (!best || s < best.score)) best = { id: o.id, delta: step, score: s };
    }
    for (const [id, cur] of servings) {
      if (cur - step < 0) continue;
      const s = tryChange(id, -step);
      if (s < score - 1e-9 && (!best || s < best.score)) best = { id, delta: -step, score: s };
    }
    if (!best) break;

    const chosen = byId.get(best.id)!;
    totals = add(totals, chosen, best.delta);
    if (isJunk(chosen)) penalty += junkPenalty * (best.delta / step);
    score = best.score;
    const n = (servings.get(best.id) ?? 0) + best.delta;
    if (n <= 0) servings.delete(best.id);
    else servings.set(best.id, n);
  }

  const lines = [...servings.entries()]
    .map(([id, n]) => ({ id, name: byId.get(id)!.name, servings: n }))
    .sort((a, b) => b.servings - a.servings || a.name.localeCompare(b.name));

  return { lines, totals, score: score - penalty };
}

/** Split the rest of the day's macros across the meals that are left. */
export function mealTarget(remaining: Macros, mealsLeft: number): Macros {
  const n = Math.max(1, mealsLeft);
  return {
    calories: Math.max(0, remaining.calories / n),
    protein: Math.max(0, remaining.protein / n),
    carbs: Math.max(0, remaining.carbs / n),
    fat: Math.max(0, remaining.fat / n),
  };
}
