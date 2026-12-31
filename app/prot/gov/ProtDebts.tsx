"use client";

import { useEffect, useState } from "react";
import { describe } from "@/lib/resources";

type Debt = {
  id: string;
  kind: string;
  amounts: Record<string, number>;
  status: string;
  created_at: string;
};

const STATUS: Record<string, string> = { open: "owing", collected: "collected", waived: "waived (gift)" };

export default function ProtDebts() {
  const [debts, setDebts] = useState<Debt[] | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/prot/gov/debts", { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (res.ok) setDebts(json.debts);
        else setMsg(json.error || "Could not load");
      })
      .catch(() => setMsg("Could not load"));
  }, []);

  const total: Record<string, number> = {};
  for (const d of debts ?? []) {
    if (d.status !== "open") continue;
    for (const [k, v] of Object.entries(d.amounts)) {
      total[k] = Math.round(((total[k] ?? 0) + Number(v)) * 100) / 100;
    }
  }

  return (
    <div className="mx-auto max-w-lg px-3 pt-2">
      <div className="card space-y-2 !p-4 text-sm">
        <p className="font-semibold">Debt to Evergreen</p>
        {msg && <p className="text-xs">{msg}</p>}
        {!debts && !msg && <p className="text-[var(--muted)]">Loading…</p>}
        {debts && <p>{Object.keys(total).length ? `You owe: ${describe(total)}` : "Nothing owing."}</p>}
        {(debts ?? []).map((d) => (
          <p key={d.id} className="text-xs text-[var(--muted)]">
            {new Date(d.created_at).toLocaleDateString()} · {d.kind} · {STATUS[d.status] ?? d.status} · {describe(d.amounts)}
          </p>
        ))}
      </div>
    </div>
  );
}
