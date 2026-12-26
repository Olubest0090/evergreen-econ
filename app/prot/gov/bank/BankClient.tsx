"use client";

import { useState } from "react";
import { RESOURCES, LABEL, fmt } from "@/lib/resources";

type View = "offshore" | "send" | "disburse";
type Row = { nationId: number; leader: string; need: Record<string, number> };

const TITLE = { offshore: "Send to offshore", send: "Send", disburse: "Disburse" };
const INPUT = "w-full rounded-lg border border-[var(--border)] bg-black/30 px-2 py-1.5 text-sm";
const list = (a: Record<string, number>) =>
  Object.entries(a).map(([k, v]) => `${LABEL[k] || k} ${fmt(v)}`).join(" · ") || "Nothing";

export default function BankClient({ view }: { view: View }) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [receiver, setReceiver] = useState("");
  const [taxId, setTaxId] = useState("");
  const [days, setDays] = useState("7");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [available, setAvailable] = useState<Record<string, number> | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(body: Record<string, unknown>) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/prot/gov/bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      setMsg(res.ok ? json.message ?? "" : json.error ?? "No clear answer. Check in game before retrying.");
      return res.ok ? json : null;
    } catch {
      setMsg("No clear answer. Check in game before retrying.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    const picked = Object.fromEntries(Object.entries(amounts).filter(([, v]) => v.trim()));
    const where = view === "offshore" ? "from your alliance bank to the offshore" : `to nation ${receiver}`;
    const text = Object.entries(picked).map(([k, v]) => `${LABEL[k]} ${v}`).join(", ");
    if (!confirm(`Send ${text} ${where}?`)) return;
    void call({ action: view, amounts: picked, receiver, confirm: true, requestId: crypto.randomUUID() });
  }

  return (
    <main className="mx-auto max-w-lg space-y-3 px-3 pb-10 pt-2">
      <h1 className="text-xl font-bold">
        <span className="grad-text">{TITLE[view]}</span>
      </h1>
      {msg && <p className="rounded-xl border border-[var(--border)] bg-black/20 px-3 py-2 text-sm" role="status">{msg}</p>}

      {view === "offshore" ? (
        <button className="btn-ghost w-full text-sm" disabled={busy} onClick={() => void call({ action: "test" })}>
          Test connection
        </button>
      ) : (
        <button
          className="btn-ghost w-full text-sm"
          disabled={busy}
          onClick={async () => setAvailable((await call({ action: "available" }))?.available ?? null)}
        >
          Show available funds
        </button>
      )}
      {available && <p className="text-sm text-[var(--muted)]">{list(available)}</p>}

      {view === "disburse" ? (
        <div className="card space-y-2 !p-4">
          <input className={INPUT} inputMode="numeric" placeholder="In-game tax bracket ID" value={taxId}
            onChange={(e) => { setTaxId(e.target.value); setRows(null); }} />
          <input className={INPUT} inputMode="numeric" placeholder="Days" value={days}
            onChange={(e) => { setDays(e.target.value); setRows(null); }} />
          <button className="btn w-full" disabled={busy}
            onClick={async () => setRows((await call({ action: "preview", taxId, days }))?.rows ?? null)}>
            Preview
          </button>
          {rows?.map((r) => (
            <p key={r.nationId} className="text-sm">
              {r.leader}: <span className="text-[var(--muted)]">{list(r.need)}</span>
            </p>
          ))}
          {rows && (
            <button className="btn w-full" disabled={busy || !rows.length}
              onClick={async () => {
                if (!confirm(`Send to ${rows.length} members?`)) return;
                await call({ action: "disburse", taxId, days, confirm: true, requestId: crypto.randomUUID() });
                setRows(null);
              }}>
              Send to {rows.length} members
            </button>
          )}
        </div>
      ) : (
        <form onSubmit={send} className="card space-y-2 !p-4">
          {view === "send" && (
            <input className={INPUT} inputMode="numeric" placeholder="Receiver nation ID" value={receiver}
              onChange={(e) => setReceiver(e.target.value)} required />
          )}
          {RESOURCES.map((r) => (
            <label key={r} className="grid grid-cols-2 items-center gap-2 text-sm">
              {LABEL[r]}
              <input className={INPUT} value={amounts[r] ?? ""} onChange={(e) => setAmounts({ ...amounts, [r]: e.target.value })} />
            </label>
          ))}
          <button type="submit" className="btn w-full" disabled={busy}>
            {busy ? "Sending…" : "Send"}
          </button>
        </form>
      )}
    </main>
  );
}
