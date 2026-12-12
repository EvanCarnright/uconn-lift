import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../auth.js";
import { one, query } from "../db.js";
import { HttpError } from "../errors.js";
import { dailyTargets, type Goal } from "../lib/macros.js";
import { formatSlot, type LifterProfile, rankMatches, type Slot } from "../lib/matching.js";

export const socialRouter = Router();
socialRouter.use(requireAuth);

export const GYMS = ["rec_center", "hilltop", "off_campus"] as const;
export const SPLITS = ["full_body", "upper_lower", "ppl", "bro_split", "powerlifting", "other"] as const;

const slotSchema = z
  .object({
    day: z.number().int().min(0).max(6),
    start: z.number().int().min(0).max(24 * 60),
    end: z.number().int().min(0).max(24 * 60),
  })
  .refine((s) => s.end > s.start, "slot end has to be after start");

const profileSchema = z.object({
  bodyweight_lb: z.number().min(70).max(500).nullable().optional(),
  goal: z.enum(["cut", "maintain", "bulk"]).optional(),
  experience: z.enum(["beginner", "intermediate", "advanced"]).optional(),
  split: z.enum(SPLITS).optional(),
  gym: z.enum(GYMS).optional(),
  availability: z.array(slotSchema).max(28).optional(),
  bio: z.string().max(280).optional(),
  open_to_partner: z.boolean().optional(),
  target_calories: z.number().int().min(1000).max(7000).nullable().optional(),
  target_protein: z.number().int().min(30).max(400).nullable().optional(),
});

interface ProfileRow {
  user_id: number;
  name: string;
  bodyweight_lb: number | null;
  goal: Goal;
  experience: LifterProfile["experience"];
  split: string;
  gym: string;
  availability: Slot[];
  bio: string;
  open_to_partner: boolean;
  target_calories: number | null;
  target_protein: number | null;
}

const PROFILE_COLS = `p.user_id, u.name, p.bodyweight_lb, p.goal, p.experience, p.split, p.gym,
  p.availability, p.bio, p.open_to_partner, p.target_calories, p.target_protein`;

async function loadProfile(userId: number) {
  const p = await one<ProfileRow>(
    `SELECT ${PROFILE_COLS} FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1`,
    [userId],
  );
  if (!p) throw new HttpError(404, "profile not found");
  const targets = p.bodyweight_lb
    ? dailyTargets(p.bodyweight_lb, p.goal, { calories: p.target_calories, protein: p.target_protein })
    : null;
  return { ...p, targets };
}

socialRouter.get("/profile", async (req: AuthedRequest, res) => {
  res.json(await loadProfile(req.userId!));
});

socialRouter.put("/profile", async (req: AuthedRequest, res) => {
  const body = profileSchema.parse(req.body);
  const entries = Object.entries(body).filter(([, v]) => v !== undefined);
  if (entries.length === 0) throw new HttpError(400, "nothing to update");

  // column names come from the zod schema keys, never from the client, so this is safe to interpolate
  const sets = entries.map(([k], i) => `${k} = $${i + 2}`);
  const values = entries.map(([k, v]) => (k === "availability" ? JSON.stringify(v) : v));
  await one(`UPDATE profiles SET ${sets.join(", ")}, updated_at = now() WHERE user_id = $1`, [req.userId, ...values]);
  res.json(await loadProfile(req.userId!));
});

const toLifter = (p: ProfileRow): LifterProfile => ({
  userId: p.user_id,
  experience: p.experience,
  goal: p.goal,
  split: p.split,
  gym: p.gym,
  availability: p.availability,
});

socialRouter.get("/partners/matches", async (req: AuthedRequest, res) => {
  const me = await one<ProfileRow>(
    `SELECT ${PROFILE_COLS} FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1`,
    [req.userId],
  );
  if (!me) throw new HttpError(404, "profile not found");
  if (!me.availability.length) {
    res.json({ matches: [], hint: "add the times you usually lift to see matches" });
    return;
  }

  // people who are open to partners and who I haven't already got a request going with
  const pool = await query<ProfileRow>(
    `SELECT ${PROFILE_COLS} FROM profiles p JOIN users u ON u.id = p.user_id
      WHERE p.open_to_partner AND p.user_id <> $1
        AND NOT EXISTS (
          SELECT 1 FROM partner_requests r
           WHERE (r.from_user = $1 AND r.to_user = p.user_id) OR (r.from_user = p.user_id AND r.to_user = $1))`,
    [req.userId],
  );
  const byId = new Map(pool.map((p) => [p.user_id, p]));
  const matches = rankMatches(toLifter(me), pool.map(toLifter)).map((m) => {
    const p = byId.get(m.userId)!;
    return {
      userId: m.userId,
      name: p.name,
      bio: p.bio,
      experience: p.experience,
      split: p.split,
      gym: p.gym,
      score: m.score,
      reasons: m.reasons,
      sharedTimes: m.sharedSlots.map(formatSlot),
    };
  });
  res.json({ matches });
});

socialRouter.post("/partners/requests", async (req: AuthedRequest, res) => {
  const { toUserId } = z.object({ toUserId: z.number().int().positive() }).parse(req.body);
  if (toUserId === req.userId) throw new HttpError(400, "you can't partner with yourself");
  const target = await one("SELECT 1 FROM profiles WHERE user_id = $1 AND open_to_partner", [toUserId]);
  if (!target) throw new HttpError(404, "that lifter isn't looking for a partner");
  const row = await one(
    `INSERT INTO partner_requests (from_user, to_user) VALUES ($1, $2)
     ON CONFLICT (from_user, to_user) DO NOTHING RETURNING id, status`,
    [req.userId, toUserId],
  );
  if (!row) throw new HttpError(409, "request already sent");
  res.status(201).json(row);
});

socialRouter.get("/partners/requests", async (req: AuthedRequest, res) => {
  const rows = await query(
    `SELECT r.id, r.status, r.created_at,
            CASE WHEN r.from_user = $1 THEN 'outgoing' ELSE 'incoming' END AS direction,
            u.id AS other_id, u.name AS other_name,
            CASE WHEN r.status = 'accepted' THEN u.email END AS other_email
       FROM partner_requests r
       JOIN users u ON u.id = CASE WHEN r.from_user = $1 THEN r.to_user ELSE r.from_user END
      WHERE r.from_user = $1 OR r.to_user = $1
      ORDER BY r.created_at DESC`,
    [req.userId],
  );
  res.json(rows);
});

socialRouter.patch("/partners/requests/:id", async (req: AuthedRequest, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const { status } = z.object({ status: z.enum(["accepted", "declined"]) }).parse(req.body);
  // only the person who got the request can answer it
  const row = await one(
    `UPDATE partner_requests SET status = $3
      WHERE id = $1 AND to_user = $2 AND status = 'pending' RETURNING id, status`,
    [id, req.userId, status],
  );
  if (!row) throw new HttpError(404, "no pending request with that id");
  res.json(row);
});
