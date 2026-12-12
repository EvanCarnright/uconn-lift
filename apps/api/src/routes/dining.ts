import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { proteinDensity } from "../lib/macros.js";

export const diningRouter = Router();

export const MEALS = ["breakfast", "lunch", "dinner"] as const;

export const menuQuery = z.object({
  hall: z.string().min(1),
  date: z.iso.date().optional(),
  meal: z.enum(MEALS).optional(),
  sort: z.enum(["protein", "density", "calories", "name"]).default("density"),
  minProtein: z.coerce.number().min(0).optional(),
});

export interface MenuRow {
  id: number;
  hall: string;
  served_on: string;
  meal: string;
  station: string;
  name: string;
  serving: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export function today(): string {
  // dining halls run on Eastern time
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
}

export async function fetchMenu(hall: string, date: string, meal?: string): Promise<MenuRow[]> {
  return query<MenuRow>(
    `SELECT m.id, h.slug AS hall, m.served_on, m.meal, m.station, m.name, m.serving,
            m.calories, m.protein_g, m.carbs_g, m.fat_g
       FROM menu_items m JOIN dining_halls h ON h.id = m.hall_id
      WHERE h.slug = $1 AND m.served_on = $2 AND ($3::text IS NULL OR m.meal = $3)
      ORDER BY m.meal, m.station, m.name`,
    [hall, date, meal ?? null],
  );
}

diningRouter.get("/halls", async (_req, res) => {
  res.json(await query("SELECT slug, name FROM dining_halls ORDER BY name"));
});

diningRouter.get("/menu", async (req, res) => {
  const q = menuQuery.parse(req.query);
  let rows = await fetchMenu(q.hall, q.date ?? today(), q.meal);
  if (q.minProtein !== undefined) rows = rows.filter((r) => r.protein_g >= q.minProtein!);

  const withDensity = rows.map((r) => ({
    ...r,
    protein_per_100kcal: Math.round(proteinDensity({ protein: r.protein_g, calories: r.calories }) * 10) / 10,
  }));
  const sorters: Record<string, (a: (typeof withDensity)[0], b: (typeof withDensity)[0]) => number> = {
    protein: (a, b) => b.protein_g - a.protein_g,
    density: (a, b) => b.protein_per_100kcal - a.protein_per_100kcal,
    calories: (a, b) => a.calories - b.calories,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  withDensity.sort(sorters[q.sort]);
  res.json(withDensity);
});
