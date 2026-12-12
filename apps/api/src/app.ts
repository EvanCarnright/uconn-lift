import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pool } from "./db.js";
import { errorHandler } from "./errors.js";
import { authRouter } from "./routes/auth.js";
import { diningRouter } from "./routes/dining.js";
import { nutritionRouter } from "./routes/nutrition.js";
import { socialRouter } from "./routes/social.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: (process.env.WEB_ORIGIN ?? "http://localhost:3000").split(","),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "50kb" }));
  app.use(cookieParser());

  app.get("/health", async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ ok: true });
  });

  app.use("/auth", authRouter);
  app.use("/dining", diningRouter);
  app.use("/nutrition", nutritionRouter);
  app.use("/", socialRouter);

  app.use((_req, res) => res.status(404).json({ error: "not found" }));
  app.use(errorHandler);
  return app;
}
