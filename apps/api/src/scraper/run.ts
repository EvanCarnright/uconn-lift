/**
 * Pull today's menus from the FoodPro site into the database.
 *
 *   npm run scrape                     # every hall, today
 *   npm run scrape -- south 2026-12-14 # one hall, one day
 *
 * Runs once a day from a cron job. Requests are spaced out so we don't
 * hammer the dining site.
 */
import { one, pool, query } from "../db.js";
import { today } from "../routes/dining.js";
import { type Label, parseLabel, parseShortMenu } from "./foodpro.js";

const BASE = process.env.FOODPRO_BASE ?? "https://nutritionanalysis.dds.uconn.edu/";
const DELAY_MS = 400;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function menuUrl(foodproId: string, hallName: string, date: string): string {
  const [y, m, d] = date.split("-");
  const params = new URLSearchParams({
    sName: "UCONN Dining Services",
    locationNum: foodproId,
    locationName: hallName,
    naFlag: "1",
    dtdate: `${Number(m)}/${Number(d)}/${y}`,
  });
  return `${BASE}shortmenu.aspx?${params}`;
}

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": "uconn-lift menu sync (student project)" } });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return res.text();
}

export async function scrapeHall(slug: string, date: string): Promise<number> {
  const hall = await one<{ id: number; name: string; foodpro_id: string | null }>(
    "SELECT id, name, foodpro_id FROM dining_halls WHERE slug = $1",
    [slug],
  );
  if (!hall?.foodpro_id) throw new Error(`no FoodPro id for hall ${slug}`);

  const items = parseShortMenu(await get(menuUrl(hall.foodpro_id, hall.name, date)), BASE);
  const labels = new Map<string, Label | null>(); // same item often shows up at several meals
  let saved = 0;

  for (const item of items) {
    if (!item.labelUrl) continue;
    if (!labels.has(item.labelUrl)) {
      await sleep(DELAY_MS);
      try {
        labels.set(item.labelUrl, parseLabel(await get(item.labelUrl)));
      } catch (err) {
        console.warn(`  skipped ${item.name}: ${(err as Error).message}`);
        labels.set(item.labelUrl, null);
      }
    }
    const label = labels.get(item.labelUrl);
    if (!label) continue;
    await query(
      `INSERT INTO menu_items (hall_id, served_on, meal, station, name, serving, calories, protein_g, carbs_g, fat_g)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (hall_id, served_on, meal, name) DO UPDATE
         SET station = EXCLUDED.station, serving = EXCLUDED.serving, calories = EXCLUDED.calories,
             protein_g = EXCLUDED.protein_g, carbs_g = EXCLUDED.carbs_g, fat_g = EXCLUDED.fat_g`,
      [hall.id, date, item.meal, item.station, item.name, label.serving, label.calories, label.protein, label.carbs, label.fat],
    );
    saved++;
  }
  return saved;
}

async function main() {
  const [onlyHall, dateArg] = process.argv.slice(2);
  const date = dateArg ?? today();
  const halls = onlyHall
    ? [{ slug: onlyHall }]
    : await query<{ slug: string }>("SELECT slug FROM dining_halls WHERE foodpro_id IS NOT NULL ORDER BY slug");
  for (const { slug } of halls) {
    try {
      console.log(`${slug}: ${await scrapeHall(slug, date)} items for ${date}`);
    } catch (err) {
      console.error(`${slug}: failed (${(err as Error).message})`);
    }
  }
  await pool.end();
}

main();
