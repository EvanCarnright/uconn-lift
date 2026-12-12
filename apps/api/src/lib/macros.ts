export interface Macros {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type Goal = "cut" | "maintain" | "bulk";

export const ZERO: Macros = { calories: 0, protein: 0, carbs: 0, fat: 0 };

export function add(a: Macros, b: Macros, times = 1): Macros {
  return {
    calories: a.calories + b.calories * times,
    protein: a.protein + b.protein * times,
    carbs: a.carbs + b.carbs * times,
    fat: a.fat + b.fat * times,
  };
}

export function subtract(a: Macros, b: Macros): Macros {
  return add(a, b, -1);
}

export function round(m: Macros): Macros {
  return {
    calories: Math.round(m.calories),
    protein: Math.round(m.protein),
    carbs: Math.round(m.carbs),
    fat: Math.round(m.fat),
  };
}

/**
 * Rough daily targets for someone who lifts.
 *
 * Maintenance is estimated at 15 kcal per lb of bodyweight (a common rule of
 * thumb for active college students). Cut is -500 kcal, bulk is +300 (a lean
 * bulk). Protein is 1 g/lb, fat is 25% of calories, carbs get the rest.
 * Manual overrides win if the user set them.
 */
export function dailyTargets(
  bodyweightLb: number,
  goal: Goal,
  overrides: { calories?: number | null; protein?: number | null } = {},
): Macros {
  if (!(bodyweightLb > 0)) throw new Error("bodyweight must be positive");
  const maintenance = bodyweightLb * 15;
  const delta = goal === "cut" ? -500 : goal === "bulk" ? 300 : 0;
  const calories = overrides.calories ?? Math.round(maintenance + delta);
  const protein = overrides.protein ?? Math.round(bodyweightLb * (goal === "cut" ? 1.1 : 1.0));
  const fat = Math.round((calories * 0.25) / 9);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  return { calories, protein, carbs, fat };
}

/** Calories implied by the macros, useful for catching bad nutrition data. */
export function caloriesFromMacros(m: Pick<Macros, "protein" | "carbs" | "fat">): number {
  return m.protein * 4 + m.carbs * 4 + m.fat * 9;
}

/** Grams of protein per 100 kcal. Higher means leaner protein. */
export function proteinDensity(m: Pick<Macros, "protein" | "calories">): number {
  return m.calories > 0 ? (m.protein / m.calories) * 100 : 0;
}
