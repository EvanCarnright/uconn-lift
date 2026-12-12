/**
 * Local dev data: the dining halls, a week of sample menus, and a few demo
 * lifters so partner matching has someone to match with.
 *
 * Sample menu items use typical dining hall portions and nutrition values.
 * Run `npm run scrape` to load real menus from the dining site instead.
 */
import bcrypt from "bcryptjs";
import { pool, query, withTransaction } from "./db.js";
import { migrate } from "./migrate.js";
import { today } from "./routes/dining.js";

export const HALLS = [
  ["buckley", "Buckley"],
  ["gelfenbien", "Gelfenbien Commons (Towers)"],
  ["mcmahon", "McMahon"],
  ["north", "North"],
  ["northwest", "Northwest"],
  ["putnam", "Putnam"],
  ["south", "South Campus Marketplace"],
  ["whitney", "Whitney"],
] as const;

// [station, name, serving, kcal, protein, carbs, fat]
type Item = [string, string, string, number, number, number, number];

const BREAKFAST: Item[] = [
  ["Grill", "Scrambled Eggs", "1/2 cup", 170, 12, 2, 12],
  ["Grill", "Egg White Scramble", "1/2 cup", 70, 13, 1, 1],
  ["Grill", "Turkey Sausage Links", "2 links", 110, 10, 1, 7],
  ["Grill", "Bacon", "3 slices", 130, 9, 0, 10],
  ["Grill", "Home Fries", "1/2 cup", 160, 2, 24, 6],
  ["Grill", "Buttermilk Pancakes", "2 pancakes", 240, 6, 40, 6],
  ["Breakfast Bar", "Oatmeal", "1 cup", 160, 6, 28, 3],
  ["Breakfast Bar", "Greek Yogurt, Plain", "6 oz", 100, 17, 6, 0],
  ["Breakfast Bar", "Granola", "1/4 cup", 140, 3, 22, 5],
  ["Breakfast Bar", "Banana", "1 medium", 105, 1, 27, 0],
  ["Bakery", "Bagel, Plain", "1 bagel", 270, 10, 53, 2],
  ["Bakery", "Peanut Butter", "2 tbsp", 190, 7, 7, 16],
  ["Beverages", "Skim Milk", "8 oz", 90, 8, 12, 0],
];

const LUNCH: Item[] = [
  ["Grill", "Grilled Chicken Breast", "4 oz", 190, 35, 0, 4],
  ["Grill", "Cheeseburger", "1 burger", 520, 28, 35, 29],
  ["Grill", "Black Bean Burger", "1 patty", 220, 11, 30, 7],
  ["Grill", "French Fries", "1 cup", 320, 4, 42, 15],
  ["Deli", "Turkey Breast", "3 oz", 90, 17, 2, 1],
  ["Deli", "Whole Wheat Wrap", "1 wrap", 170, 5, 28, 4],
  ["Pizza", "Cheese Pizza", "1 slice", 290, 12, 34, 11],
  ["Pizza", "Pepperoni Pizza", "1 slice", 320, 13, 34, 14],
  ["Entree", "Beef Chili", "1 cup", 280, 22, 24, 10],
  ["Entree", "Brown Rice", "1/2 cup", 110, 2, 23, 1],
  ["Salad Bar", "Mixed Greens", "2 cups", 15, 1, 3, 0],
  ["Salad Bar", "Hard Boiled Egg", "1 egg", 70, 6, 0, 5],
  ["Salad Bar", "Chickpeas", "1/4 cup", 70, 4, 12, 1],
  ["Salad Bar", "Cottage Cheese", "1/2 cup", 110, 13, 5, 5],
  ["Soup", "Chicken Noodle Soup", "1 cup", 110, 8, 13, 3],
];

const DINNER: Item[] = [
  ["Entree", "Baked Salmon", "4 oz", 230, 25, 0, 14],
  ["Entree", "Herb Roasted Chicken Thigh", "1 thigh", 250, 24, 0, 16],
  ["Entree", "Beef Stir Fry", "1 cup", 300, 24, 16, 15],
  ["Entree", "Penne Marinara", "1 cup", 260, 9, 50, 3],
  ["Entree", "Tofu Teriyaki", "1 cup", 210, 14, 18, 9],
  ["Entree", "Turkey Meatballs", "4 meatballs", 240, 22, 8, 13],
  ["Sides", "White Rice", "1/2 cup", 120, 2, 27, 0],
  ["Sides", "Roasted Sweet Potatoes", "1/2 cup", 130, 2, 24, 3],
  ["Sides", "Steamed Broccoli", "1 cup", 50, 4, 10, 0],
  ["Sides", "Mashed Potatoes", "1/2 cup", 170, 3, 22, 8],
  ["Sides", "Garlic Bread", "1 slice", 160, 4, 20, 7],
  ["Grill", "Grilled Chicken Breast", "4 oz", 190, 35, 0, 4],
  ["Dessert", "Chocolate Chip Cookie", "1 cookie", 200, 2, 28, 10],
  ["Beverages", "Chocolate Milk", "8 oz", 190, 8, 30, 5],
];

// shuffle which items each hall has each day so the menus differ, but stay deterministic
function pick<T>(items: T[], seed: number, keep: number): T[] {
  let s = seed;
  const rand = () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
  return [...items].sort(() => rand() - 0.5).slice(0, keep);
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const DEMO_LIFTERS = [
  { name: "Jordan K.", exp: "intermediate", goal: "bulk", split: "ppl", gym: "rec_center", bw: 175,
    slots: [[1, 960, 1080], [3, 960, 1080], [5, 900, 1020]], bio: "PPL, trying to hit a 315 squat by spring" },
  { name: "Priya S.", exp: "beginner", goal: "cut", split: "full_body", gym: "rec_center", bw: 135,
    slots: [[2, 420, 510], [4, 420, 510], [6, 600, 720]], bio: "New to lifting, early mornings work best" },
  { name: "Marcus T.", exp: "advanced", goal: "maintain", split: "powerlifting", gym: "rec_center", bw: 205,
    slots: [[1, 1020, 1140], [3, 1020, 1140], [6, 660, 780]], bio: "Powerlifting club. Happy to spot and help with form" },
  { name: "Alex R.", exp: "intermediate", goal: "bulk", split: "upper_lower", gym: "hilltop", bw: 160,
    slots: [[1, 960, 1050], [2, 960, 1050], [4, 960, 1050], [5, 960, 1050]], bio: "Upper/lower 4x a week" },
  { name: "Sam W.", exp: "intermediate", goal: "maintain", split: "ppl", gym: "rec_center", bw: 150,
    slots: [[0, 780, 900], [3, 990, 1080], [5, 990, 1080]], bio: "" },
] as const;

export async function seed(days = 7): Promise<void> {
  await migrate();
  const start = today();
  await withTransaction(async (c) => {
    for (const [slug, name] of HALLS) {
      await c.query(
        "INSERT INTO dining_halls (slug, name) VALUES ($1, $2) ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name",
        [slug, name],
      );
    }
    const halls = (await c.query<{ id: number; slug: string }>("SELECT id, slug FROM dining_halls")).rows;

    for (let d = 0; d < days; d++) {
      const date = addDays(start, d);
      for (const [h, hall] of halls.entries()) {
        const meals: [string, Item[], number][] = [
          ["breakfast", BREAKFAST, 10],
          ["lunch", LUNCH, 12],
          ["dinner", DINNER, 11],
        ];
        for (const [meal, items, keep] of meals) {
          for (const [station, item, serving, kcal, p, carb, fat] of pick(items, d * 31 + h * 7 + keep, keep)) {
            await c.query(
              `INSERT INTO menu_items (hall_id, served_on, meal, station, name, serving, calories, protein_g, carbs_g, fat_g)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
              [hall.id, date, meal, station, item, serving, kcal, p, carb, fat],
            );
          }
        }
      }
    }

    // demo accounts so the partner page isn't empty locally. password: liftdemo123
    const hash = await bcrypt.hash("liftdemo123", 10);
    for (const [i, l] of DEMO_LIFTERS.entries()) {
      const email = `demo${i + 1}@uconn.edu`;
      const user = await c.query<{ id: number }>(
        `INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [email, hash, l.name],
      );
      const availability = l.slots.map(([day, s, e]) => ({ day, start: s, end: e }));
      await c.query(
        `INSERT INTO profiles (user_id, bodyweight_lb, goal, experience, split, gym, availability, bio, open_to_partner)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true)
         ON CONFLICT (user_id) DO UPDATE SET availability = EXCLUDED.availability, open_to_partner = true`,
        [user.rows[0].id, l.bw, l.goal, l.exp, l.split, l.gym, JSON.stringify(availability), l.bio],
      );
    }
  });
}

if (/seed\.(ts|js)$/.test(process.argv[1] ?? "")) {
  seed()
    .then(async () => {
      const [{ count }] = await query<{ count: string }>("SELECT count(*) FROM menu_items");
      console.log(`seeded ${HALLS.length} halls, ${count} menu items, ${DEMO_LIFTERS.length} demo lifters`);
      await pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
