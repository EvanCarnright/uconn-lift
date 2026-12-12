"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, GYM_LABELS, type Match, type PartnerRequest, SPLIT_LABELS } from "@/lib/api";
import { useUser } from "@/lib/useUser";

export default function PartnersPage() {
  const user = useUser();
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [hint, setHint] = useState("");
  const [requests, setRequests] = useState<PartnerRequest[]>([]);

  const load = useCallback(async () => {
    const m = await api<{ matches: Match[]; hint?: string }>("/partners/matches");
    setMatches(m.matches);
    setHint(m.hint ?? "");
    setRequests(await api<PartnerRequest[]>("/partners/requests"));
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function send(id: number) {
    await api("/partners/requests", { method: "POST", json: { toUserId: id } });
    load();
  }

  async function answer(id: number, status: "accepted" | "declined") {
    await api(`/partners/requests/${id}`, { method: "PATCH", json: { status } });
    load();
  }

  if (!user || matches === null) return <p className="muted">Loading...</p>;
  const incoming = requests.filter((r) => r.direction === "incoming" && r.status === "pending");
  const partners = requests.filter((r) => r.status === "accepted");
  const sent = requests.filter((r) => r.direction === "outgoing" && r.status === "pending");

  return (
    <div className="stack">
      <h1>Gym partners</h1>

      {incoming.length > 0 && (
        <div className="card">
          <h2>Requests for you</h2>
          {incoming.map((r) => (
            <div key={r.id} className="row spread item">
              <span>{r.other_name} wants to lift with you</span>
              <div className="row">
                <button className="small" onClick={() => answer(r.id, "accepted")}>
                  Accept
                </button>
                <button className="small secondary" onClick={() => answer(r.id, "declined")}>
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {partners.length > 0 && (
        <div className="card">
          <h2>Your partners</h2>
          {partners.map((r) => (
            <div key={r.id} className="row spread item">
              <span>{r.other_name}</span>
              <a href={`mailto:${r.other_email}`}>{r.other_email}</a>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h2>Suggested for you</h2>
        {hint && (
          <p className="notice">
            {hint}. <Link href="/profile">Edit your schedule</Link>
          </p>
        )}
        {!hint && matches.length === 0 && <p className="muted">No one with overlapping times yet. Check back later.</p>}
        <div className="grid2">
          {matches.map((m) => (
            <div key={m.userId} className="match">
              <div className="row spread">
                <h3>{m.name}</h3>
                <span className="score" title="match score out of 100">
                  {m.score}
                </span>
              </div>
              <p className="muted small">
                {m.experience} · {SPLIT_LABELS[m.split] ?? m.split} · {GYM_LABELS[m.gym] ?? m.gym}
              </p>
              {m.bio && <p>{m.bio}</p>}
              <p className="small">
                <b>Free together:</b> {m.sharedTimes.join(", ")}
              </p>
              <p className="small muted">{m.reasons.join(" · ")}</p>
              <button className="small" onClick={() => send(m.userId)}>
                Ask to lift
              </button>
            </div>
          ))}
        </div>
      </div>

      {sent.length > 0 && (
        <p className="muted small">Waiting to hear back from: {sent.map((r) => r.other_name).join(", ")}</p>
      )}
    </div>
  );
}
