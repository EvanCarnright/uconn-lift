export type Experience = "beginner" | "intermediate" | "advanced";

export interface Slot {
  day: number; // 0 = Sunday
  start: number; // minutes after midnight
  end: number;
}

export interface LifterProfile {
  userId: number;
  experience: Experience;
  goal: string;
  split: string;
  gym: string;
  availability: Slot[];
}

export interface Match {
  userId: number;
  score: number; // 0..100
  sharedMinutes: number;
  sharedSlots: Slot[];
  reasons: string[];
}

const LEVEL: Record<Experience, number> = { beginner: 0, intermediate: 1, advanced: 2 };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// a session shorter than this isn't a real workout together
const MIN_SESSION = 45;

/** Merge overlapping or touching slots on the same day. */
export function normalize(slots: Slot[]): Slot[] {
  const sorted = slots
    .filter((s) => s.end > s.start)
    .map((s) => ({ ...s }))
    .sort((a, b) => a.day - b.day || a.start - b.start);
  const out: Slot[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && last.day === s.day && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push(s);
  }
  return out;
}

/** Overlapping windows of at least MIN_SESSION minutes. Two-pointer sweep over sorted slots. */
export function overlap(a: Slot[], b: Slot[]): Slot[] {
  const A = normalize(a);
  const B = normalize(b);
  const out: Slot[] = [];
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    const x = A[i];
    const y = B[j];
    if (x.day !== y.day) {
      if (x.day < y.day) i++;
      else j++;
      continue;
    }
    const start = Math.max(x.start, y.start);
    const end = Math.min(x.end, y.end);
    if (end - start >= MIN_SESSION) out.push({ day: x.day, start, end });
    if (x.end < y.end) i++;
    else j++;
  }
  return out;
}

export function formatSlot(s: Slot): string {
  const t = (m: number) => {
    const h = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, "0");
    const ampm = h >= 12 ? "pm" : "am";
    return `${((h + 11) % 12) + 1}:${mm}${ampm}`;
  };
  return `${DAYS[s.day]} ${t(s.start)}-${t(s.end)}`;
}

/**
 * Score a possible partner from 0 to 100.
 *   50 pts: schedule overlap (full marks at 4+ hours a week together)
 *   20 pts: same gym
 *   20 pts: similar experience (same level 20, one apart 10, two apart 0)
 *   10 pts: same split or same goal (5 each)
 * Nobody gets matched without at least one shared session, since then
 * nothing else matters.
 */
export function scorePair(me: LifterProfile, other: LifterProfile): Match | null {
  const shared = overlap(me.availability, other.availability);
  const sharedMinutes = shared.reduce((sum, s) => sum + (s.end - s.start), 0);
  if (sharedMinutes === 0) return null;

  const reasons: string[] = [];
  const schedule = Math.min(1, sharedMinutes / 240) * 50;
  reasons.push(`${shared.length} shared time${shared.length === 1 ? "" : "s"} a week`);

  let gym = 0;
  if (me.gym === other.gym) {
    gym = 20;
    reasons.push("same gym");
  }

  const gap = Math.abs(LEVEL[me.experience] - LEVEL[other.experience]);
  const exp = gap === 0 ? 20 : gap === 1 ? 10 : 0;
  if (gap === 0) reasons.push(`both ${me.experience}`);

  let style = 0;
  if (me.split === other.split) {
    style += 5;
    reasons.push("same split");
  }
  if (me.goal === other.goal) {
    style += 5;
    reasons.push(`both ${me.goal === "maintain" ? "maintaining" : me.goal + "ing"}`);
  }

  return {
    userId: other.userId,
    score: Math.round(schedule + gym + exp + style),
    sharedMinutes,
    sharedSlots: shared,
    reasons,
  };
}

export function rankMatches(me: LifterProfile, others: LifterProfile[], limit = 20): Match[] {
  return others
    .filter((o) => o.userId !== me.userId)
    .map((o) => scorePair(me, o))
    .filter((m): m is Match => m !== null)
    .sort((a, b) => b.score - a.score || b.sharedMinutes - a.sharedMinutes)
    .slice(0, limit);
}
