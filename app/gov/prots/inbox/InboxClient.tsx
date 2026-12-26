"use client";

import { useCallback, useEffect, useState } from "react";
import { describe } from "@/lib/resources";

type Member = { leader_name: string | null; nation_id: number; alliance_id: number | null };
type Row = {
  id: string;
  kind: string;
  status: string;
  amounts: Record<string, number>;
  purpose: string | null;
  created_at: string;
  econ_members: Member | null;
};
type Debt = {
  id: string;
  alliance_id: number;
  kind: string;
  amounts: Record<string, number>;
  status: string;
  created_at: string;
};

export default function InboxClient() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/gov/prots/inbox", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg(json.error || "Could not load");
    setRows(json.requests);
    setDebts(json.debts);
    setNames(
      Object.fromEntries(
        (json.prots as { alliance_id: number; name: string }[]).map((p) => [Number(p.alliance_id), p.name])
      )
    );
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(id: string, op: string, question: string) {
    if (!window.confirm(question)) return;
    setBusy(true);
    const res = await fetch("/api/gov/prots/inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, op }),
    });
    const json = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Saved" : json.error || "Could not save");
    await load();
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-2xl space-y-2 px-3 pb-10 pt-2 text-sm">
      <h1 className="text-lg font-bold">Prot debts</h1>
      {msg && <p className="card !p-2.5 text-xs">{msg}</p>}
      {debts.length === 0 && <p className="text-[var(--muted)]">No debts yet.</p>}
      {debts.map((d) => (
        <div key={d.id} className="card">
          <p className="font-semibold">
            {names[Number(d.alliance_id)] ?? `Alliance #${d.alliance_id}`} · {d.kind} · {d.status}
          </p>
          <p className="mt-1">{describe(d.amounts)}</p>
          <p className="text-[10.5px] text-[var(--muted)]">{new Date(d.created_at).toLocaleString()}</p>
          {d.status === "open" && (
            <div className="mt-2 flex gap-2">
              <button className="btn-ghost" disabled={busy} onClick={() => void act(d.id, "collect", "Collect in full from their deposit?")}>Collect full</button>
              <button className="btn-ghost btn-danger" disabled={busy} onClick={() => void act(d.id, "waive", "Waive? They keep the funds as a gift.")}>Waive</button>
            </div>
          )}
        </div>
      ))}

      <h2 className="pt-3 text-lg font-bold">Prot requests</h2>
      {!rows && <p className="text-[var(--muted)]">Loading…</p>}
      {rows?.length === 0 && <p className="text-[var(--muted)]">Nothing here.</p>}
      {rows?.map((r) => {
        const offshore = r.kind === "prot_offshore";
        const done = offshore ? "Confirm received" : "Add to their deposit";
        const question = offshore
          ? "Confirm received?"
          : "Add to their deposit and open a debt? Don't send anything in-game.";
        return (
          <div key={r.id} className="card">
            <p className="font-semibold">
              {names[Number(r.econ_members?.alliance_id)] ?? "Unknown prot"} · {r.kind.replace("prot_", "")} · {r.status}
            </p>
            <p className="mt-1">{describe(r.amounts)}</p>
            {r.purpose && <p className="text-xs text-[var(--muted)]">{r.purpose}</p>}
            <p className="text-[10.5px] text-[var(--muted)]">
              {r.econ_members?.leader_name} (#{r.econ_members?.nation_id}) · {new Date(r.created_at).toLocaleString()}
            </p>
            {(r.status === "pending" || r.status === "approved") && (
              <div className="mt-2 flex gap-2">
                {r.status === "pending" && (
                  <button className="btn-ghost" disabled={busy} onClick={() => void act(r.id, "approve", "Approve?")}>Approve</button>
                )}
                {r.status === "approved" && (
                  <button className="btn-ghost" disabled={busy} onClick={() => void act(r.id, "paid", question)}>{done}</button>
                )}
                <button className="btn-ghost btn-danger" disabled={busy} onClick={() => void act(r.id, "deny", "Deny?")}>Deny</button>
              </div>
            )}
          </div>
        );
      })}
    </main>
  );
}
