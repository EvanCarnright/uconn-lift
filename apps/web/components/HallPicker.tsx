"use client";

import { useEffect, useState } from "react";
import { api, type Meal, MEALS } from "@/lib/api";

interface Props {
  hall: string;
  meal: Meal;
  onChange: (next: { hall: string; meal: Meal }) => void;
}

export default function HallPicker({ hall, meal, onChange }: Props) {
  const [halls, setHalls] = useState<{ slug: string; name: string }[]>([]);

  useEffect(() => {
    api<{ slug: string; name: string }[]>("/dining/halls").then(setHalls);
  }, []);

  return (
    <div className="row">
      <label>
        Dining hall
        <select value={hall} onChange={(e) => onChange({ hall: e.target.value, meal })}>
          {halls.map((h) => (
            <option key={h.slug} value={h.slug}>
              {h.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Meal
        <select value={meal} onChange={(e) => onChange({ hall, meal: e.target.value as Meal })}>
          {MEALS.map((m) => (
            <option key={m} value={m}>
              {m[0].toUpperCase() + m.slice(1)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
