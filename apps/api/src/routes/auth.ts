import bcrypt from "bcryptjs";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { clearSession, issueSession, requireAuth, type AuthedRequest } from "../auth.js";
import { one } from "../db.js";
import { HttpError } from "../errors.js";

export const authRouter = Router();

// used when the email isn't registered, so a login takes the same time either way
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 1000 : 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "too many login attempts, try again in a few minutes" },
});

const registerSchema = z.object({
  email: z
    .email()
    .transform((e) => e.toLowerCase().trim())
    .refine((e) => e.endsWith("@uconn.edu"), "use your @uconn.edu email"),
  password: z.string().min(8, "password needs at least 8 characters").max(128),
  name: z.string().trim().min(1).max(60),
});

const loginSchema = z.object({
  email: z.string().transform((e) => e.toLowerCase().trim()),
  password: z.string().min(1),
});

authRouter.post("/register", loginLimiter, async (req, res) => {
  const body = registerSchema.parse(req.body);
  const existing = await one("SELECT id FROM users WHERE email = $1", [body.email]);
  if (existing) throw new HttpError(409, "an account with that email already exists");

  const hash = await bcrypt.hash(body.password, 12);
  const user = await one<{ id: number }>(
    "INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3) RETURNING id",
    [body.email, hash, body.name],
  );
  await one("INSERT INTO profiles (user_id) VALUES ($1)", [user!.id]);
  issueSession(res, user!.id);
  res.status(201).json({ id: user!.id, email: body.email, name: body.name });
});

authRouter.post("/login", loginLimiter, async (req, res) => {
  const body = loginSchema.parse(req.body);
  const user = await one<{ id: number; password_hash: string; name: string }>(
    "SELECT id, password_hash, name FROM users WHERE email = $1",
    [body.email],
  );
  const ok = await bcrypt.compare(
    body.password,
    user?.password_hash ?? DUMMY_HASH,
  );
  if (!user || !ok) throw new HttpError(401, "wrong email or password");
  issueSession(res, user.id);
  res.json({ id: user.id, email: body.email, name: user.name });
});

authRouter.post("/logout", (_req, res) => {
  clearSession(res);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  const user = await one("SELECT id, email, name, created_at FROM users WHERE id = $1", [req.userId]);
  if (!user) throw new HttpError(401, "not logged in");
  res.json(user);
});
