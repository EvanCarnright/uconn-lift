"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import MacroBar from "@/components/MacroBar";
import { api, type Day } from "@/lib/api";
import { useUser } from "@/lib/useUser";

export default function Dashboard() {
  const user = useUser();
  const [day, setDay] = useState<Day | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<Day>("/nutrition/day").then(setDay).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function remove(id: number) {
    await api(`/nutrition/log/${id}`, { method: "DELETE" });
    load();
  }

  async function quickAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const num = (k: string) => Number(f.get(k) || 0);
    try {
      await api("/nutrition/log", {
        method: "POST",
        json: { name: f.get("name"), calories: num("calories"), protein: num("protein"), carbs: num("carbs"), fat: num("fat") },
      });
      e.currentTarget.reset();
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!user || !day) return <p className="muted">Loading...</p>;
  const t = day.targets;

  return (
    <div className="stack">
      <h1>Hey {user.name.split(" ")[0]}</h1>
      {error && <p className="error">{error}</p>}

      {!t && (
        <div className="card notice">
          Add your bodyweight and goal on your <Link href="/profile">profile</Link> to get daily targets.
        </div>
      )}

      <div className="card">
        <div className="row spread">
          <h2>Today</h2>
          {day.remaining && (
            <span className="pill">
              {Math.max(0, day.remaining.protein)}g protein / {Math.max(0, day.remaining.calories)} kcal left
            </span>
          )}
        </div>
        <MacroBar label="Calories" value={day.eaten.calories} target={t?.calories} unit="kcal" />
        <MacroBar label="Protein" value={day.eaten.protein} target={t?.protein} />
        <MacroBar label="Carbs" value={day.eaten.carbs} target={t?.carbs} />
        <MacroBar label="Fat" value={day.eaten.fat} target={t?.fat} />
        <div className="row">
          <Link className="button" href="/planner">
            Plan my next meal
          </Link>
          <Link className="button secondary" href="/menu">
            Browse menus
          </Link>
        </div>
      </div>

      <div className="card">
        <h2>What you ate</h2>
        {day.logs.length === 0 ? (
          <p className="muted">Nothing logged yet today.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Food</th>
                <th>Servings</th>
                <th>kcal</th>
                <th>P</th>
                <th>C</th>
                <th>F</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {day.logs.map((l) => (
                <tr key={l.id}>
                  <td>{l.name}</td>
                  <td>{l.servings}</td>
                  <td>{Math.round(l.calories)}</td>
                  <td>{Math.round(l.protein_g)}</td>
                  <td>{Math.round(l.carbs_g)}</td>
                  <td>{Math.round(l.fat_g)}</td>
                  <td>
                    <button className="link danger" onClick={() => remove(l.id)} aria-label={`remove ${l.name}`}>
                      remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <details>
          <summary>Add something that isn't on a menu</summary>
          <form className="inline-form" onSubmit={quickAdd}>
            <input name="name" placeholder="Protein shake" required maxLength={80} />
            <input name="calories" type="number" min="0" placeholder="kcal" required />
            <input name="protein" type="number" min="0" placeholder="protein" required />
            <input name="carbs" type="number" min="0" placeholder="carbs" />
            <input name="fat" type="number" min="0" placeholder="fat" />
            <button>Add</button>
          </form>
        </details>
      </div>
    </div>
  );
}
