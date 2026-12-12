import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { pool } from "../src/db.js";
import { today } from "../src/routes/dining.js";
import { seed } from "../src/seed.js";

const app = createApp();

async function signup(email: string, name = "Test Lifter") {
  const agent = request.agent(app);
  const res = await agent.post("/auth/register").send({ email, password: "squat-bench-dead", name });
  expect(res.status).toBe(201);
  return agent;
}

beforeAll(async () => {
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await seed(2);
});

afterAll(async () => {
  await pool.end();
});

describe("auth", () => {
  it("only lets uconn emails sign up", async () => {
    const res = await request(app).post("/auth/register").send({ email: "a@gmail.com", password: "longenough1", name: "A" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/uconn/);
  });

  it("registers, sets an httpOnly cookie, and logs in", async () => {
    const res = await request(app).post("/auth/register").send({ email: "Evan.Test@UConn.edu", password: "longenough1", name: "Evan" });
    expect(res.status).toBe(201);
    expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly/);
    expect(res.body.email).toBe("evan.test@uconn.edu");

    const dupe = await request(app).post("/auth/register").send({ email: "evan.test@uconn.edu", password: "longenough1", name: "Evan" });
    expect(dupe.status).toBe(409);

    const bad = await request(app).post("/auth/login").send({ email: "evan.test@uconn.edu", password: "wrong-password" });
    expect(bad.status).toBe(401);

    const agent = request.agent(app);
    expect((await agent.post("/auth/login").send({ email: "evan.test@uconn.edu", password: "longenough1" })).status).toBe(200);
    expect((await agent.get("/auth/me")).body.name).toBe("Evan");
    await agent.post("/auth/logout");
    expect((await agent.get("/auth/me")).status).toBe(401);
  });

  it("never returns password hashes", async () => {
    const agent = await signup("hash.check@uconn.edu");
    const me = await agent.get("/auth/me");
    expect(JSON.stringify(me.body)).not.toMatch(/\$2[aby]\$/);
  });

  it("rejects a forged session cookie", async () => {
    const res = await request(app).get("/nutrition/day").set("Cookie", "lift_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0.");
    expect(res.status).toBe(401);
  });
});

describe("dining", () => {
  it("lists halls and today's menu sorted by protein density", async () => {
    const halls = await request(app).get("/dining/halls");
    expect(halls.body.length).toBe(8);

    const menu = await request(app).get("/dining/menu").query({ hall: "south", meal: "lunch" });
    expect(menu.status).toBe(200);
    expect(menu.body.length).toBeGreaterThan(5);
    const d = menu.body.map((m: { protein_per_100kcal: number }) => m.protein_per_100kcal);
    expect(d).toEqual([...d].sort((a, b) => b - a));
    expect(menu.body[0].served_on).toBe(today());
  });

  it("validates input", async () => {
    expect((await request(app).get("/dining/menu").query({ hall: "south", meal: "brunch" })).status).toBe(400);
  });
});

describe("nutrition", () => {
  it("needs a login", async () => {
    expect((await request(app).get("/nutrition/day")).status).toBe(401);
  });

  it("logs food, totals the day, and plans a plate", async () => {
    const agent = await signup("macro.tracker@uconn.edu");

    expect((await agent.post("/nutrition/plan").send({ hall: "south", meal: "dinner" })).status).toBe(400);
    const saved = await agent.put("/profile").send({ bodyweight_lb: 180, goal: "bulk" });
    expect(saved.body.targets.calories).toBe(180 * 15 + 300);

    const menu = await request(app).get("/dining/menu").query({ hall: "south", meal: "breakfast" });
    const item = menu.body[0];
    const logged = await agent.post("/nutrition/log").send({ menuItemId: item.id, servings: 2 });
    expect(logged.status).toBe(201);
    expect(logged.body.protein_g).toBeCloseTo(item.protein_g * 2);

    await agent.post("/nutrition/log").send({ name: "Protein shake", calories: 160, protein: 30, carbs: 5, fat: 2 });

    const day = await agent.get("/nutrition/day");
    expect(day.body.logs).toHaveLength(2);
    expect(day.body.eaten.protein).toBe(Math.round(item.protein_g * 2 + 30));
    expect(day.body.remaining.calories).toBe(day.body.targets.calories - day.body.eaten.calories);

    const plan = await agent.post("/nutrition/plan").send({ hall: "south", meal: "lunch" });
    expect(plan.status).toBe(200);
    expect(plan.body.plate.length).toBeGreaterThan(0);
    expect(plan.body.totals.protein).toBeGreaterThan(20);
  });

  it("can't delete someone else's log", async () => {
    const a = await signup("owner@uconn.edu");
    const b = await signup("intruder@uconn.edu");
    const log = await a.post("/nutrition/log").send({ name: "Eggs", calories: 140, protein: 12, carbs: 1, fat: 10 });
    expect((await b.delete(`/nutrition/log/${log.body.id}`)).status).toBe(404);
    expect((await a.delete(`/nutrition/log/${log.body.id}`)).status).toBe(204);
  });
});

describe("gym partners", () => {
  it("matches with seeded lifters and handles requests", async () => {
    const me = await signup("find.partner@uconn.edu", "Evan");
    const empty = await me.get("/partners/matches");
    expect(empty.body.matches).toEqual([]);

    await me.put("/profile").send({
      experience: "intermediate",
      goal: "bulk",
      split: "ppl",
      gym: "rec_center",
      open_to_partner: true,
      availability: [
        { day: 1, start: 960, end: 1080 },
        { day: 3, start: 960, end: 1080 },
      ],
    });
    const { body } = await me.get("/partners/matches");
    expect(body.matches.length).toBeGreaterThan(0);
    const top = body.matches[0];
    expect(top.name).toBe("Jordan K."); // same gym, level, goal and split, 4 shared hours
    expect(top.sharedTimes).toContain("Mon 4:00pm-6:00pm");

    expect((await me.post("/partners/requests").send({ toUserId: top.userId })).status).toBe(201);
    expect((await me.post("/partners/requests").send({ toUserId: top.userId })).status).toBe(409);

    // they drop out of matches once a request exists
    const after = await me.get("/partners/matches");
    expect(after.body.matches.map((m: { userId: number }) => m.userId)).not.toContain(top.userId);

    // the demo user accepts, and only then is the email shared
    const jordan = request.agent(app);
    await jordan.post("/auth/login").send({ email: "demo1@uconn.edu", password: "liftdemo123" });
    const incoming = await jordan.get("/partners/requests");
    const req = incoming.body.find((r: { other_name: string }) => r.other_name === "Evan");
    expect(req.other_email).toBeNull();
    expect((await me.patch(`/partners/requests/${req.id}`).send({ status: "accepted" })).status).toBe(404);
    expect((await jordan.patch(`/partners/requests/${req.id}`).send({ status: "accepted" })).status).toBe(200);
    const mine = await me.get("/partners/requests");
    expect(mine.body[0].other_email).toBe("demo1@uconn.edu");
  });

  it("validates availability", async () => {
    const me = await signup("bad.slots@uconn.edu");
    const res = await me.put("/profile").send({ availability: [{ day: 1, start: 900, end: 800 }] });
    expect(res.status).toBe(400);
  });
});
