/**
 * Parser for FoodPro, the menu system UConn Dining uses for its nutrition site.
 *
 * Two kinds of pages matter:
 *   shortmenu.aspx  - one hall's menu for a day, grouped by meal and station,
 *                     with a link to a nutrition label for each item
 *   label.aspx      - the nutrition facts for one item
 *
 * The label parser works off the page text instead of exact HTML positions,
 * since FoodPro's markup is old table soup and changes a bit between installs.
 */
import * as cheerio from "cheerio";

export interface ShortMenuItem {
  meal: "breakfast" | "lunch" | "dinner";
  station: string;
  name: string;
  labelUrl: string | null;
}

export interface Label {
  serving: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

const MEAL_NAMES: Record<string, ShortMenuItem["meal"]> = {
  breakfast: "breakfast",
  brunch: "lunch",
  lunch: "lunch",
  dinner: "dinner",
};

function cleanStation(s: string): string {
  // FoodPro writes stations like "-- GRILL --"
  return s
    .replace(/-{2,}/g, "")
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function parseShortMenu(html: string, baseUrl: string): ShortMenuItem[] {
  const $ = cheerio.load(html);
  const items: ShortMenuItem[] = [];
  let meal: ShortMenuItem["meal"] | null = null;
  let station = "";

  // walk the page in order, since meals and stations are just headers before their items
  $(".shortmenumeals, .shortmenucats, .shortmenurecipes").each((_, el) => {
    const node = $(el);
    const text = node.text().replace(/\s+/g, " ").trim();
    if (node.hasClass("shortmenumeals")) {
      meal = MEAL_NAMES[text.toLowerCase()] ?? null;
      station = "";
    } else if (node.hasClass("shortmenucats")) {
      station = cleanStation(text);
    } else if (meal && text) {
      const href = node.find("a").attr("href") ?? node.closest("a").attr("href");
      items.push({
        meal,
        station,
        name: text,
        labelUrl: href ? new URL(href, baseUrl).toString() : null,
      });
    }
  });
  return items;
}

function grams(text: string, label: RegExp): number | null {
  const m = text.match(new RegExp("(?:" + label.source + ")" + String.raw`\s*:?\s*(\d+(?:\.\d+)?)\s*g`, "i"));
  return m ? Number(m[1]) : null;
}

export function parseLabel(html: string): Label | null {
  const $ = cheerio.load(html);
  const text = $("body").text().replace(/ /g, " ").replace(/\s+/g, " ");

  const cal = text.match(/Calories\s*:?\s*(\d+(?:\.\d+)?)/i);
  const protein = grams(text, /Protein/);
  const carbs = grams(text, /Total Carbohydrate|Tot\. Carb\.?/);
  const fat = grams(text, /Total Fat|Tot\. Fat/);
  if (!cal || protein === null || carbs === null || fat === null) return null;

  const serving = text.match(/Serving Size\s*:?\s*([^]+?)(?=\s*(Amount Per Serving|Calories))/i);
  return {
    serving: serving ? serving[1].trim().slice(0, 40) : "1 serving",
    calories: Number(cal[1]),
    protein,
    carbs,
    fat,
  };
}
