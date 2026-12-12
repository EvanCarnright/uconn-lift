import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

export const COOKIE = "lift_session";
const TTL_SECONDS = 60 * 60 * 24 * 7;

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("JWT_SECRET must be set in production");
  return "dev-only-secret-change-me";
}

export interface AuthedRequest extends Request {
  userId?: number;
}

export function issueSession(res: Response, userId: number): void {
  const token = jwt.sign({ sub: String(userId) }, secret(), { expiresIn: TTL_SECONDS, algorithm: "HS256" });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: TTL_SECONDS * 1000,
    path: "/",
  });
}

export function clearSession(res: Response): void {
  res.clearCookie(COOKIE, { path: "/" });
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = req.cookies?.[COOKIE];
  if (!token) {
    res.status(401).json({ error: "not logged in" });
    return;
  }
  try {
    const payload = jwt.verify(token, secret(), { algorithms: ["HS256"] }) as jwt.JwtPayload;
    req.userId = Number(payload.sub);
    next();
  } catch {
    clearSession(res);
    res.status(401).json({ error: "session expired" });
  }
}
