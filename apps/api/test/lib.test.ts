import { describe, expect, it } from "vitest";
import { caloriesFromMacros, dailyTargets, proteinDensity } from "../src/lib/macros.js";
import { formatSlot, type LifterProfile, normalize, overlap, rankMatches, scorePair } from "../src/lib/matching.js";
import { buildPlate, distance, mealTarget } from "../src/lib/planner.js";
import { parseLabel, parseShortMenu } from "../src/scraper/foodpro.js";

describe("macros", () => {
  it("builds targets that add up", () => {
    const t = dailyTargets(180, "maintain");
    expect(t.calories).toBe(2700);
    expect(t.protein).toBe(180);
    // carbs fill whatever protein and fat don't use, so the macros should roughly match the calories
    expect(Math.abs(caloriesFromMacros(t) - t.calories)).toBeLessThan(15);
  });

  it("cuts and bulks move calories the right way", () => {
    expect(dailyTargets(180, "cut").calories).toBeLessThan(dailyTargets(180, "maintain").calories);
    expect(dailyTargets(180, "bulk").calories).toBeGreaterThan(dailyTargets(180, "maintain").calories);
  });

  it("respects overrides", () => {
    expect(dailyTargets(180, "bulk", { calories: 3500, protein: 200 })).toMatchObject({ calories: 3500, protein: 200 });
  });

  it("rejects bad bodyweight", () => {
    expect(() => dailyTargets(0, "cut")).toThrow();
  });

  it("protein density", () => {
    expect(proteinDensity({ protein: 35, calories: 190 })).toBeCloseTo(18.4, 1);
    expect(proteinDensity({ protein: 0, calories: 0 })).toBe(0);
  });
});

describe("planner", () => {
  const menu = [
    { id: 1, name: "Grilled Chicken", calories: 190, protein: 35, carbs: 0, fat: 4 },
    { id: 2, name: "Brown Rice", calories: 110, protein: 2, carbs: 23, fat: 1 },
    { id: 3, name: "Broccoli", calories: 50, protein: 4, carbs: 10, fat: 0 },
    { id: 4, name: "Cookie", calories: 200, protein: 2, carbs: 28, fat: 10 },
    { id: 5, name: "Cheeseburger", calories: 520, protein: 28, carbs: 35, fat: 29 },
  ];

  it("gets close to a high protein target and skips junk", () => {
    const target = { calories: 650, protein: 60, carbs: 60, fat: 15 };
    const plan = buildPlate(menu, target);
    const ids = plan.lines.map((l) => l.id);
    expect(ids).toContain(1);
    expect(ids).not.toContain(4);
    expect(plan.totals.protein).toBeGreaterThanOrEqual(50);
    expect(Math.abs(plan.totals.calories - target.calories)).toBeLessThan(150);
    expect(plan.score).toBeLessThan(distance({ calories: 0, protein: 0, carbs: 0, fat: 0 }, target));
  });

  it("fills a big calorie gap with real food before dessert", () => {
    const plan = buildPlate(menu, { calories: 2700, protein: 150, carbs: 360, fat: 75 });
    const cookie = plan.lines.find((l) => l.id === 4);
    const rice = plan.lines.find((l) => l.id === 2);
    expect(rice).toBeDefined();
    expect(cookie?.servings ?? 0).toBeLessThan(rice!.servings);
  });

  it("respects max items and servings", () => {
    const plan = buildPlate(menu, { calories: 3000, protein: 250, carbs: 300, fat: 100 }, { maxItems: 2, maxServingsPerItem: 1.5 });
    expect(plan.lines.length).toBeLessThanOrEqual(2);
    for (const l of plan.lines) expect(l.servings).toBeLessThanOrEqual(1.5);
  });

  it("returns an empty plate when nothing is left to eat", () => {
    const plan = buildPlate(menu, { calories: 0, protein: 0, carbs: 0, fat: 0 });
    expect(plan.lines).toEqual([]);
  });

  it("splits what's left across the remaining meals", () => {
    expect(mealTarget({ calories: 1500, protein: 120, carbs: 150, fat: 45 }, 3)).toEqual({ calories: 500, protein: 40, carbs: 50, fat: 15 });
    expect(mealTarget({ calories: -200, protein: 10, carbs: 0, fat: 0 }, 1).calories).toBe(0);
  });
});

describe("matching", () => {
  const base = (id: number, availability: LifterProfile["availability"], over: Partial<LifterProfile> = {}): LifterProfile => ({
    userId: id,
    experience: "intermediate",
    goal: "bulk",
    split: "ppl",
    gym: "rec_center",
    availability,
    ...over,
  });

  it("merges overlapping slots", () => {
    expect(normalize([{ day: 1, start: 600, end: 700 }, { day: 1, start: 650, end: 800 }, { day: 2, start: 0, end: 60 }])).toEqual([
      { day: 1, start: 600, end: 800 },
      { day: 2, start: 0, end: 60 },
    ]);
  });

  it("finds shared windows of 45+ minutes only", () => {
    const a = [{ day: 1, start: 960, end: 1080 }, { day: 3, start: 600, end: 660 }];
    const b = [{ day: 1, start: 1000, end: 1200 }, { day: 3, start: 630, end: 700 }];
    expect(overlap(a, b)).toEqual([{ day: 1, start: 1000, end: 1080 }]);
  });

  it("formats slots", () => {
    expect(formatSlot({ day: 1, start: 960, end: 1080 })).toBe("Mon 4:00pm-6:00pm");
    expect(formatSlot({ day: 0, start: 420, end: 750 })).toBe("Sun 7:00am-12:30pm");
  });

  it("no shared time means no match", () => {
    expect(scorePair(base(1, [{ day: 1, start: 600, end: 700 }]), base(2, [{ day: 2, start: 600, end: 700 }]))).toBeNull();
  });

  it("ranks the better fit first", () => {
    const me = base(1, [{ day: 1, start: 960, end: 1080 }, { day: 3, start: 960, end: 1080 }]);
    const great = base(2, [{ day: 1, start: 960, end: 1080 }, { day: 3, start: 960, end: 1080 }]);
    const ok = base(3, [{ day: 1, start: 960, end: 1080 }], { gym: "hilltop", experience: "advanced", goal: "cut" });
    const ranked = rankMatches(me, [ok, great, me]);
    expect(ranked.map((m) => m.userId)).toEqual([2, 3]);
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
    expect(ranked[0].score).toBeLessThanOrEqual(100);
  });
});

describe("foodpro parser", () => {
  const shortMenu = `
    <table><tr><td><div class="shortmenumeals">Breakfast</div></td></tr>
    <tr><td><div class="shortmenucats"><span>-- GRILL --</span></div></td></tr>
    <tr><td><div class="shortmenurecipes"><span><a href="label.aspx?RecNumAndPort=111">Scrambled Eggs</a></span></div></td></tr>
    <tr><td><div class="shortmenumeals">Lunch</div></td></tr>
    <tr><td><div class="shortmenucats">-- DELI --</div></td></tr>
    <tr><td><div class="shortmenurecipes"><a href="label.aspx?RecNumAndPort=222">Turkey&nbsp;Breast</a></div></td></tr>
    </table>`;

  it("reads meals, stations and items in order", () => {
    const items = parseShortMenu(shortMenu, "https://example.test/");
    expect(items).toEqual([
      { meal: "breakfast", station: "Grill", name: "Scrambled Eggs", labelUrl: "https://example.test/label.aspx?RecNumAndPort=111" },
      { meal: "lunch", station: "Deli", name: "Turkey Breast", labelUrl: "https://example.test/label.aspx?RecNumAndPort=222" },
    ]);
  });

  it("reads a nutrition label", () => {
    const label = `<body><div>Serving Size&nbsp;4 OZ</div><div>Amount Per Serving</div>
      <b>Calories</b>&nbsp;190 <b>Total Fat</b>&nbsp;4.5g <b>Tot. Carb.</b> 0g <b>Protein</b>&nbsp;35g</body>`;
    expect(parseLabel(label)).toEqual({ serving: "4 OZ", calories: 190, protein: 35, carbs: 0, fat: 4.5 });
  });

  it("returns null when a label is missing numbers", () => {
    expect(parseLabel("<body>Nutritional information is not available</body>")).toBeNull();
  });
});
