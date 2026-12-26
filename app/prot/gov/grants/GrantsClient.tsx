"use client";

import { useCallback, useEffect, useState } from "react";
import { RESOURCES, LABEL, fmt } from "@/lib/resources";

type Grant = {
  id: string;
  nation_id: number;
  leader_name: string | null;
  grant_type: string;
  amounts: Record<string, number>;
  status: string;
  note: string | null;
};
type Member = { id: string; nation_id: number; leader_name: string | null };

const INPUT = "w-full rounded-lg border border-[var(--border)] bg-black/30 px-2 py-1.5 text-sm";

export default function GrantsClient() {
  const [grants, setGrants] = useState<Grant[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [memberId, setMemberId] = useState("");
  const [grantType, setGrantType] = useState("city");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/prot/gov/grants", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg(json.error ?? "Could not load");
    setGrants(json.grants ?? []);
    setMembers(json.members ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch("/api/prot/gov/grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      setMsg(res.ok ? "Saved" : json.error ?? "Failed");
      if (res.ok) {
        setAmounts({});
        setNote("");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg space-y-3 px-3 pb-10 pt-2">
      <h1 className="text-xl font-bold">
        <span className="grad-text">Grants</span>
      </h1>
      <p className="text-sm text-[var(--muted)]">Records only. Nothing is sent from here.</p>
      {msg && <p className="rounded-xl border border-[var(--border)] bg-black/20 px-3 py-2 text-sm" role="status">{msg}</p>}
      <form
        className="card space-y-2 !p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const picked = Object.fromEntries(Object.entries(amounts).filter(([, v]) => v.trim()));
          void post({ action: "issue", memberId, grantType, amounts: picked, note });
        }}
      >
        <select className={INPUT} value={memberId} onChange={(e) => setMemberId(e.target.value)} required>
          <option value="">Choose member</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.leader_name} (#{m.nation_id})
            </option>
          ))}
        </select>
        <select className={INPUT} value={grantType} onChange={(e) => setGrantType(e.target.value)}>
          {["city", "infra", "land", "project", "other"].map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        {RESOURCES.map((r) => (
          <label key={r} className="grid grid-cols-2 items-center gap-2 text-sm">
            {LABEL[r]}
            <input className={INPUT} value={amounts[r] ?? ""} onChange={(e) => setAmounts({ ...amounts, [r]: e.target.value })} />
          </label>
        ))}
        <input className={INPUT} placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="submit" className="btn w-full" disabled={busy}>Record grant</button>
      </form>
      {grants.map((g) => (
        <div key={g.id} className="card !p-4 text-sm">
          <p className="font-semibold">
            {g.leader_name} (#{g.nation_id}) · {g.grant_type} · {g.status}
          </p>
          <p className="text-[var(--muted)]">
            {Object.entries(g.amounts).map(([k, v]) => `${LABEL[k] || k} ${fmt(v)}`).join(" · ")}
          </p>
          {g.note && <p className="text-[var(--muted)]">{g.note}</p>}
          {g.status === "active" && (
            <div className="mt-2 flex gap-2">
              {(["collected", "waived"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  className="btn-ghost text-xs"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Mark this grant ${a}?`)) void post({ action: a, id: g.id });
                  }}
                >
                  Mark {a}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </main>
  );
}
