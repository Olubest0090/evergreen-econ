"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { describe } from "@/lib/resources";

type Data = {
  backing: { offshored: Record<string, number>; used: Record<string, number>; available: Record<string, number> };
  withdrawals: {
    id: string;
    amounts: Record<string, number>;
    status: string;
    requested_at: string;
    econ_members: { leader_name: string | null; nation_id: number } | null;
  }[];
  log: { id: number; action: string; created_at: string }[];
};

function Records() {
  const view = useSearchParams().get("view") || "withdrawals";
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/prot/gov/records", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (r.ok) setData(j as Data);
        else setMsg(j.error || "Could not load");
      })
      .catch(() => setMsg("Could not load"));
  }, []);

  return (
    <main className="mx-auto max-w-lg space-y-2 px-3 pb-10 pt-2 text-sm">
      <h1 className="text-lg font-bold capitalize">{view}</h1>
      {msg && <p className="card !p-2.5 text-xs">{msg}</p>}
      {!data && !msg && <p className="text-[var(--muted)]">Loading…</p>}

      {data && view === "offshore" && (
        <div className="card space-y-2 text-xs">
          <p>Offshored to Evergreen: {describe(data.backing.offshored)}</p>
          <p>Withdrawn by your members: {describe(data.backing.used)}</p>
          <p className="font-semibold">Left to withdraw: {describe(data.backing.available)}</p>
          <p className="text-[var(--muted)]">
            Send from your alliance bank to Evergreen&apos;s offshore in-game, then report it under Prot gov → Ask Evergreen → Offshore.
            It counts once Evergreen confirms it.
          </p>
        </div>
      )}

      {data && view === "withdrawals" && data.withdrawals.map((w) => (
        <div key={w.id} className="card">
          <p className="font-semibold">{w.econ_members?.leader_name} (#{w.econ_members?.nation_id}) · {w.status}</p>
          <p>{describe(w.amounts)}</p>
          <p className="text-[10.5px] text-[var(--muted)]">{new Date(w.requested_at).toLocaleString()}</p>
        </div>
      ))}

      {data && view === "log" && data.log.map((l) => (
        <div key={l.id} className="card !p-3 text-xs">
          <p className="font-semibold">{l.action.replaceAll("_", " ")}</p>
          <p className="text-[10.5px] text-[var(--muted)]">{new Date(l.created_at).toLocaleString()}</p>
        </div>
      ))}
    </main>
  );
}

export default function RecordsClient() {
  return (
    <Suspense fallback={null}>
      <Records />
    </Suspense>
  );
}
