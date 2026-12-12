"use client";

import { useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { api, GYM_LABELS, type Profile, type Slot, SPLIT_LABELS } from "@/lib/api";
import { useUser } from "@/lib/useUser";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fromTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

function ProfileForm() {
  const user = useUser();
  const welcome = useSearchParams().get("welcome");
  const [p, setP] = useState<Profile | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    api<Profile>("/profile").then((data) => {
      setP(data);
      setSlots(data.availability);
    });
  }, [user]);

  function addSlot() {
    setSlots([...slots, { day: 1, start: 16 * 60, end: 18 * 60 }]);
  }

  function updateSlot(i: number, patch: Partial<Slot>) {
    setSlots(slots.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const optionalNum = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
    setError("");
    try {
      const updated = await api<Profile>("/profile", {
        method: "PUT",
        json: {
          bodyweight_lb: optionalNum("bodyweight_lb"),
          goal: f.get("goal"),
          experience: f.get("experience"),
          split: f.get("split"),
          gym: f.get("gym"),
          bio: f.get("bio") ?? "",
          open_to_partner: f.get("open_to_partner") === "on",
          target_calories: optionalNum("target_calories"),
          target_protein: optionalNum("target_protein"),
          availability: slots,
        },
      });
      setP(updated);
      setMsg("Saved");
      setTimeout(() => setMsg(""), 2000);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!p) return <p className="muted">Loading...</p>;

  return (
    <form className="stack" onSubmit={save}>
      <h1>Your profile</h1>
      {welcome && <div className="card notice">Welcome! Fill this out so we can set your macro targets and find you a gym partner.</div>}

      <div className="card stack">
        <h2>Body and goals</h2>
        <div className="row">
          <label>
            Bodyweight (lb)
            <input name="bodyweight_lb" type="number" step="0.5" min="70" max="500" defaultValue={p.bodyweight_lb ?? ""} />
          </label>
          <label>
            Goal
            <select name="goal" defaultValue={p.goal}>
              <option value="cut">Cut</option>
              <option value="maintain">Maintain</option>
              <option value="bulk">Lean bulk</option>
            </select>
          </label>
        </div>
        <details>
          <summary>Set my own targets instead</summary>
          <div className="row">
            <label>
              Calories
              <input name="target_calories" type="number" min="1000" max="7000" defaultValue={p.target_calories ?? ""} />
            </label>
            <label>
              Protein (g)
              <input name="target_protein" type="number" min="30" max="400" defaultValue={p.target_protein ?? ""} />
            </label>
          </div>
        </details>
        {p.targets && (
          <p className="muted small">
            Current targets: {p.targets.calories} kcal, {p.targets.protein}g protein, {p.targets.carbs}g carbs, {p.targets.fat}g fat
          </p>
        )}
      </div>

      <div className="card stack">
        <h2>Lifting</h2>
        <div className="row">
          <label>
            Experience
            <select name="experience" defaultValue={p.experience}>
              <option value="beginner">Beginner (under 1 year)</option>
              <option value="intermediate">Intermediate (1 to 3 years)</option>
              <option value="advanced">Advanced (3+ years)</option>
            </select>
          </label>
          <label>
            Split
            <select name="split" defaultValue={p.split}>
              {Object.entries(SPLIT_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            Gym
            <select name="gym" defaultValue={p.gym}>
              {Object.entries(GYM_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Short bio
          <textarea name="bio" maxLength={280} rows={2} defaultValue={p.bio} placeholder="What you're training for, PRs, anything" />
        </label>
      </div>

      <div className="card stack">
        <h2>When you usually lift</h2>
        {slots.map((s, i) => (
          <div key={i} className="row slot">
            <select value={s.day} onChange={(e) => updateSlot(i, { day: Number(e.target.value) })}>
              {DAYS.map((d, n) => (
                <option key={d} value={n}>
                  {d}
                </option>
              ))}
            </select>
            <input type="time" value={toTime(s.start)} onChange={(e) => updateSlot(i, { start: fromTime(e.target.value) })} />
            <span>to</span>
            <input type="time" value={toTime(s.end)} onChange={(e) => updateSlot(i, { end: fromTime(e.target.value) })} />
            <button type="button" className="link danger" onClick={() => setSlots(slots.filter((_, j) => j !== i))}>
              remove
            </button>
          </div>
        ))}
        <button type="button" className="secondary small" onClick={addSlot}>
          + add a time
        </button>
        <label className="check">
          <input name="open_to_partner" type="checkbox" defaultChecked={p.open_to_partner} /> Show me to other lifters looking for a partner
        </label>
      </div>

      {error && <p className="error">{error}</p>}
      <div className="row">
        <button>Save</button>
        {msg && <span className="pill good">{msg}</span>}
      </div>
    </form>
  );
}

export default function ProfilePage() {
  // useSearchParams needs a Suspense boundary in the app router
  return (
    <Suspense fallback={<p className="muted">Loading...</p>}>
      <ProfileForm />
    </Suspense>
  );
}
