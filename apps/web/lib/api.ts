export interface Macros {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface User {
  id: number;
  email: string;
  name: string;
}

export interface MenuItem {
  id: number;
  hall: string;
  served_on: string;
  meal: Meal;
  station: string;
  name: string;
  serving: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  protein_per_100kcal: number;
}

export interface LogEntry {
  id: number;
  name: string;
  servings: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface Day {
  date: string;
  targets: Macros | null;
  eaten: Macros;
  remaining: Macros | null;
  logs: LogEntry[];
}

export interface Slot {
  day: number;
  start: number;
  end: number;
}

export interface Profile {
  user_id: number;
  name: string;
  bodyweight_lb: number | null;
  goal: "cut" | "maintain" | "bulk";
  experience: "beginner" | "intermediate" | "advanced";
  split: string;
  gym: string;
  availability: Slot[];
  bio: string;
  open_to_partner: boolean;
  target_calories: number | null;
  target_protein: number | null;
  targets?: Macros | null;
}

export interface Match {
  userId: number;
  name: string;
  bio: string;
  experience: string;
  split: string;
  gym: string;
  score: number;
  reasons: string[];
  sharedTimes: string[];
}

export interface PartnerRequest {
  id: number;
  status: "pending" | "accepted" | "declined";
  direction: "incoming" | "outgoing";
  other_id: number;
  other_name: string;
  other_email: string | null;
}

export type Meal = "breakfast" | "lunch" | "dinner";
export const MEALS: Meal[] = ["breakfast", "lunch", "dinner"];

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(`/api${path}`, {
    ...rest,
    credentials: "same-origin",
    headers: json !== undefined ? { "Content-Type": "application/json", ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `request failed (${res.status})`);
  return data as T;
}

/** Pick a sensible meal for right now (Eastern time, since that's where the dining halls are). */
export function currentMeal(): Meal {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "America/New_York" }).format(new Date()));
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  return "dinner";
}

export const GYM_LABELS: Record<string, string> = {
  rec_center: "Rec Center",
  hilltop: "Hilltop",
  off_campus: "Off campus",
};

export const SPLIT_LABELS: Record<string, string> = {
  full_body: "Full body",
  upper_lower: "Upper / lower",
  ppl: "Push / pull / legs",
  bro_split: "Bro split",
  powerlifting: "Powerlifting",
  other: "Other",
};
