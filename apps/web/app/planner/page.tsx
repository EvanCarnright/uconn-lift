"use client";

import Link from "next/link";
import { useState } from "react";
import HallPicker from "@/components/HallPicker";
import { api, currentMeal, type Macros, type Meal } from "@/lib/api";
import { useUser } from "@/lib/useUser";

interface Plan {
  target: Macros;
  totals: Macros;
  plate: { id: number; name: string; servings: number }[];
}

export default function PlannerPage() {
  const user = useUser();
  const [sel, setSel] = useState<{ hall: string; meal: Meal }>({ hall: "south", meal: currentMeal() });
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function build() {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      setPlan(await api<Plan>("/nutrition/plan", { method: "POST", json: sel }));
    } catch (err) {
      setPlan(null);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function logAll() {
    if (!plan) return;
    for (const line of plan.plate) {
      await api("/nutrition/log", { method: "POST", json: { menuItemId: line.id, servings: line.servings } });
    }
    setSaved(true);
  }

  if (!user) return <p className="muted">Loading...</p>;

  return (
    <div className="stack">
      <h1>Plan a meal</h1>
      <p className="muted">
        Takes what you have left for the day, splits it across your remaining meals, and picks food from the menu that
        gets you closest. Protein counts the most.
      </p>
      <div className="card">
        <div className="row spread">
          <HallPicker hall={sel.hall} meal={sel.meal} onChange={(s) => { setSel(s); setPlan(null); }} />
          <button onClick={build} disabled={busy}>
            {busy ? "Building..." : "Build my plate"}
          </button>
        </div>
        {error && (
          <p className="error">
            {error}
            {error.includes("bodyweight") && (
              <>
                {" "}
                <Link href="/profile">Go to profile</Link>
              </>
            )}
          </p>
        )}
      </div>

      {plan && (
        <div className="card">
          <h2>Your plate</h2>
          {plan.plate.length === 0 ? (
            <p className="muted">You&apos;ve already hit your targets for today. Nice.</p>
          ) : (
            <>
              <ul className="plate">
                {plan.plate.map((l) => (
                  <li key={l.id}>
                    <span className="servings">{l.servings}x</span> {l.name}
                  </li>
                ))}
              </ul>
              <table className="compare">
                <thead>
                  <tr>
                    <th />
                    <th>kcal</th>
                    <th>Protein</th>
                    <th>Carbs</th>
                    <th>Fat</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="muted">Goal for this meal</td>
                    <td>{plan.target.calories}</td>
                    <td>{plan.target.protein}g</td>
                    <td>{plan.target.carbs}g</td>
                    <td>{plan.target.fat}g</td>
                  </tr>
                  <tr>
                    <td>This plate</td>
                    <td>{plan.totals.calories}</td>
                    <td>
                      <b>{plan.totals.protein}g</b>
                    </td>
                    <td>{plan.totals.carbs}g</td>
                    <td>{plan.totals.fat}g</td>
                  </tr>
                </tbody>
              </table>
              <div className="row">
                <button onClick={logAll} disabled={saved}>
                  {saved ? "Logged" : "I ate this"}
                </button>
                <button className="secondary" onClick={build}>
                  Rebuild
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
