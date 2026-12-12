"use client";

import { useEffect, useMemo, useState } from "react";
import HallPicker from "@/components/HallPicker";
import { api, currentMeal, type Meal, type MenuItem } from "@/lib/api";
import { useUser } from "@/lib/useUser";

type Sort = "density" | "protein" | "calories" | "name";

export default function MenuPage() {
  const user = useUser();
  const [sel, setSel] = useState<{ hall: string; meal: Meal }>({ hall: "south", meal: currentMeal() });
  const [sort, setSort] = useState<Sort>("density");
  const [items, setItems] = useState<MenuItem[] | null>(null);
  const [search, setSearch] = useState("");
  const [flash, setFlash] = useState("");

  useEffect(() => {
    // ignore responses for a selection the user already moved away from
    let stale = false;
    setItems(null);
    api<MenuItem[]>(`/dining/menu?hall=${sel.hall}&meal=${sel.meal}&sort=${sort}`)
      .then((rows) => !stale && setItems(rows))
      .catch(() => !stale && setItems([]));
    return () => {
      stale = true;
    };
  }, [sel, sort]);

  const shown = useMemo(
    () => (items ?? []).filter((i) => i.name.toLowerCase().includes(search.toLowerCase())),
    [items, search],
  );

  async function log(item: MenuItem) {
    await api("/nutrition/log", { method: "POST", json: { menuItemId: item.id, servings: 1 } });
    setFlash(`Logged ${item.name}`);
    setTimeout(() => setFlash(""), 2000);
  }

  return (
    <div className="stack">
      <h1>Today&apos;s menus</h1>
      <div className="card">
        <div className="row spread">
          <HallPicker hall={sel.hall} meal={sel.meal} onChange={setSel} />
          <div className="row">
            <label>
              Sort by
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="density">Protein per calorie</option>
                <option value="protein">Most protein</option>
                <option value="calories">Fewest calories</option>
                <option value="name">Name</option>
              </select>
            </label>
            <label>
              Search
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="chicken" />
            </label>
          </div>
        </div>
      </div>

      {flash && <div className="toast">{flash}</div>}

      <div className="card">
        {items === null ? (
          <p className="muted">Loading...</p>
        ) : shown.length === 0 ? (
          <p className="muted">Nothing on this menu yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Station</th>
                <th>Serving</th>
                <th>kcal</th>
                <th>Protein</th>
                <th>Carbs</th>
                <th>Fat</th>
                <th title="grams of protein per 100 calories">P/100kcal</th>
                {user && <th />}
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.id}>
                  <td>{i.name}</td>
                  <td className="muted">{i.station}</td>
                  <td className="muted">{i.serving}</td>
                  <td>{Math.round(i.calories)}</td>
                  <td>
                    <b>{i.protein_g}g</b>
                  </td>
                  <td>{i.carbs_g}g</td>
                  <td>{i.fat_g}g</td>
                  <td>
                    <span className={i.protein_per_100kcal >= 10 ? "pill good" : "pill"}>{i.protein_per_100kcal}</span>
                  </td>
                  {user && (
                    <td>
                      <button className="small" onClick={() => log(i)}>
                        + log
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
