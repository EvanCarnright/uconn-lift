import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../auth.js";
import { one, query } from "../db.js";
import { HttpError } from "../errors.js";
import { add, dailyTargets, type Goal, type Macros, round, subtract, ZERO } from "../lib/macros.js";
import { buildPlate, mealTarget } from "../lib/planner.js";
import { fetchMenu, MEALS, today } from "./dining.js";

export const nutritionRouter = Router();
nutritionRouter.use(requireAuth);

interface LogRow {
  id: number;
  name: string;
  servings: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  menu_item_id: number | null;
  created_at: string;
}

async function targetsFor(userId: number): Promise<Macros | null> {
  const p = await one<{ bodyweight_lb: number | null; goal: Goal; target_calories: number | null; target_protein: number | null }>(
    "SELECT bodyweight_lb, goal, target_calories, target_protein FROM profiles WHERE user_id = $1",
    [userId],
  );
  if (!p?.bodyweight_lb) return null;
  return dailyTargets(p.bodyweight_lb, p.goal, { calories: p.target_calories, protein: p.target_protein });
}

function sumLogs(rows: LogRow[]): Macros {
  return rows.reduce(
    (acc, r) => add(acc, { calories: r.calories, protein: r.protein_g, carbs: r.carbs_g, fat: r.fat_g }),
    { ...ZERO },
  );
}

const dateParam = z.object({ date: z.iso.date().optional() });

// today's summary: targets, what's been eaten, what's left
nutritionRouter.get("/day", async (req: AuthedRequest, res) => {
  const date = dateParam.parse(req.query).date ?? today();
  const logs = await query<LogRow>(
    `SELECT id, name, servings, calories, protein_g, carbs_g, fat_g, menu_item_id, created_at
       FROM food_logs WHERE user_id = $1 AND eaten_on = $2 ORDER BY created_at`,
    [req.userId, date],
  );
  const eaten = round(sumLogs(logs));
  const targets = await targetsFor(req.userId!);
  res.json({
    date,
    targets,
    eaten,
    remaining: targets ? round(subtract(targets, eaten)) : null,
    logs,
  });
});

const logSchema = z.union([
  z.object({ menuItemId: z.number().int().positive(), servings: z.number().positive().max(10).default(1), date: z.iso.date().optional() }),
  z.object({
    name: z.string().trim().min(1).max(80),
    servings: z.number().positive().max(10).default(1),
    calories: z.number().min(0).max(5000),
    protein: z.number().min(0).max(500),
    carbs: z.number().min(0).max(1000),
    fat: z.number().min(0).max(500),
    date: z.iso.date().optional(),
  }),
]);

nutritionRouter.post("/log", async (req: AuthedRequest, res) => {
  const body = logSchema.parse(req.body);
  const date = body.date ?? today();
  let item: { id: number | null; name: string; calories: number; protein: number; carbs: number; fat: number };

  if ("menuItemId" in body) {
    const m = await one<{ id: number; name: string; calories: number; protein_g: number; carbs_g: number; fat_g: number }>(
      "SELECT id, name, calories, protein_g, carbs_g, fat_g FROM menu_items WHERE id = $1",
      [body.menuItemId],
    );
    if (!m) throw new HttpError(404, "menu item not found");
    item = { id: m.id, name: m.name, calories: m.calories, protein: m.protein_g, carbs: m.carbs_g, fat: m.fat_g };
  } else {
    item = { id: null, ...body };
  }

  const s = body.servings;
  const row = await one<LogRow>(
    `INSERT INTO food_logs (user_id, eaten_on, menu_item_id, name, servings, calories, protein_g, carbs_g, fat_g)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, name, servings, calories, protein_g, carbs_g, fat_g, menu_item_id, created_at`,
    [req.userId, date, item.id, item.name, s, item.calories * s, item.protein * s, item.carbs * s, item.fat * s],
  );
  res.status(201).json(row);
});

nutritionRouter.delete("/log/:id", async (req: AuthedRequest, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  // the user_id check stops people from deleting each other's logs
  const row = await one("DELETE FROM food_logs WHERE id = $1 AND user_id = $2 RETURNING id", [id, req.userId]);
  if (!row) throw new HttpError(404, "log entry not found");
  res.status(204).end();
});

const planSchema = z.object({
  hall: z.string().min(1),
  meal: z.enum(MEALS),
  date: z.iso.date().optional(),
  mealsLeft: z.number().int().min(1).max(4).optional(),
});

// suggest a plate from a dining hall's menu that fits what's left for the day
nutritionRouter.post("/plan", async (req: AuthedRequest, res) => {
  const body = planSchema.parse(req.body);
  const date = body.date ?? today();
  const targets = await targetsFor(req.userId!);
  if (!targets) throw new HttpError(400, "add your bodyweight in your profile first");

  const logs = await query<LogRow>("SELECT * FROM food_logs WHERE user_id = $1 AND eaten_on = $2", [req.userId, date]);
  const remaining = subtract(targets, sumLogs(logs));
  const left = body.mealsLeft ?? MEALS.length - MEALS.indexOf(body.meal);
  const target = mealTarget(remaining, left);

  const menu = await fetchMenu(body.hall, date, body.meal);
  if (menu.length === 0) throw new HttpError(404, "no menu found for that hall and meal");

  const plan = buildPlate(
    menu.map((m) => ({ id: m.id, name: m.name, calories: m.calories, protein: m.protein_g, carbs: m.carbs_g, fat: m.fat_g })),
    target,
  );
  res.json({ target: round(target), plate: plan.lines, totals: round(plan.totals) });
});
