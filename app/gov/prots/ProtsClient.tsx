"use client";

import { useCallback, useEffect, useState } from "react";
import { RESOURCES, LABEL, fmt } from "@/lib/resources";
import RecordingControl from "./RecordingControl";
import PreviewButton from "./PreviewButton";

type Prot = { alliance_id: number; name: string; created_at?: string };
type ProtMember = {
  id: string;
  discord_username: string;
  nation_id: number;
  nation_name: string | null;
  leader_name: string | null;
  status: string;
  prot_gov: boolean;
  prot_leader: boolean;
  last_login: string | null;
};
type Detail = {
  prot: Prot;
  members: ProtMember[];
  depositTotals: Record<string, number>;
  memberCount: number;
  govCount: number;
};

export default function ProtsClient() {
  const [prots, setProts] = useState<Prot[]>([]);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/gov/prots", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) setProts(json.prots ?? []);
    else setMsg(json.error ?? "Could not load");
  }, []);

  const loadDetail = useCallback(async (allianceId: number) => {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`/api/gov/prots?id=${allianceId}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(json.error ?? "Could not load detail");
        setDetail(null);
        return;
      }
      setDetail(json as Detail);
      setSelected(allianceId);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(url: string, init: RequestInit) {
    const res = await fetch(url, init);
    const json = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Saved" : json.error ?? "Failed");
    if (res.ok) {
      await load();
      if (selected) await loadDetail(selected);
    }
    return res.ok;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const ok = await send("/api/gov/prots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allianceId: id, name }),
    });
    if (ok) {
      setId("");
      setName("");
    }
  }

  async function toggleGov(m: ProtMember) {
    if (!selected) return;
    setBusy(true);
    try {
      await send("/api/gov/prots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_prot_gov",
          memberId: m.id,
          allianceId: selected,
          protGov: !m.prot_gov,
        }),
      });
    } finally {
      setBusy(false);
    }
  }

  async function toggleLeader(m: ProtMember) {
    if (!selected) return;
    if (!confirm("Change the leader? Any saved API key for this prot is deleted.")) return;
    setBusy(true);
    try {
      await send("/api/gov/prots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_prot_leader",
          memberId: m.id,
          allianceId: selected,
          leader: !m.prot_leader,
        }),
      });
    } finally {
      setBusy(false);
    }
  }

  const depositLines = detail
    ? RESOURCES.filter((r) => (detail.depositTotals[r] ?? 0) !== 0).map((r) => ({
        r,
        v: detail.depositTotals[r],
      }))
    : [];

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-3 pb-10 pt-2">
      <div>
        <h1 className="text-xl font-bold">
          <span className="grad-text">Protectorates</span>
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Register prot alliances. Open one to see site deposits, members, and grant prot gov.
        </p>
      </div>

      {msg && (
        <p className="rounded-xl border border-[var(--border)] bg-black/20 px-3 py-2 text-sm" role="status">
          {msg}
        </p>
      )}

      <form onSubmit={add} className="card space-y-2 !p-4">
        <p className="text-sm font-semibold">Register protectorate</p>
        <input
          className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
          inputMode="numeric"
          placeholder="Alliance ID"
          value={id}
          onChange={(e) => setId(e.target.value)}
          required
        />
        <input
          className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
          placeholder="Alliance name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <button type="submit" className="btn w-full sm:w-auto">
          Add prot
        </button>
      </form>

      <div className="card !p-0 overflow-hidden">
        <div className="border-b border-[var(--border)] px-4 py-2 text-sm font-semibold">
          Registered ({prots.length})
        </div>
        {prots.length === 0 && (
          <p className="px-4 py-6 text-sm text-[var(--muted)]">No protectorates yet.</p>
        )}
        <ul className="divide-y divide-[var(--border)]">
          {prots.map((p) => (
            <li
              key={p.alliance_id}
              className={`flex items-center justify-between gap-2 px-4 py-3 ${
                selected === p.alliance_id ? "bg-[var(--accent)]/10" : ""
              }`}
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => void loadDetail(p.alliance_id)}
              >
                <span className="font-medium">{p.name}</span>
                <span className="ml-2 text-xs text-[var(--muted)]">#{p.alliance_id}</span>
              </button>
              <button
                type="button"
                className="btn-ghost btn-danger text-xs"
                onClick={() => {
                  if (!confirm(`Remove ${p.name}? Members keep their accounts.`)) return;
                  void send(`/api/gov/prots?id=${p.alliance_id}`, { method: "DELETE" }).then(() => {
                    if (selected === p.alliance_id) {
                      setSelected(null);
                      setDetail(null);
                    }
                  });
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      </div>

      {busy && !detail && <p className="text-sm text-[var(--muted)]">Loading…</p>}

      {detail && (
        <div className="space-y-3">
          <div className="card !p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-lg font-semibold">{detail.prot.name}</p>
                <p className="text-xs text-[var(--muted)]">
                  Alliance #{detail.prot.alliance_id} · {detail.memberCount} members ·{" "}
                  {detail.govCount} prot gov
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost text-xs"
                onClick={() => {
                  setSelected(null);
                  setDetail(null);
                }}
              >
                Close
              </button>
            </div>

            <PreviewButton allianceId={Number(detail.prot.alliance_id)} />

            <RecordingControl
              key={detail.prot.alliance_id}
              allianceId={Number(detail.prot.alliance_id)}
              name={detail.prot.name}
            />

            <div className="mt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Site deposit totals
              </p>
              <p className="mt-1 text-[10.5px] text-[var(--muted)]">
                Sum of member balances on this site (not live P&amp;W bank). Deposits credit when
                members send to Evergreen / offshore and are registered with this alliance_id.
              </p>
              {depositLines.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--muted)]">No balances yet.</p>
              ) : (
                <ul className="mt-2 grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
                  {depositLines.map(({ r, v }) => (
                    <li key={r} className="rounded-lg bg-black/25 px-2 py-1">
                      <span className="text-[var(--muted)]">{LABEL[r] || r}</span>{" "}
                      <span className="font-medium">
                        {r === "money" ? "$" : ""}
                        {fmt(v)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="card !p-0 overflow-hidden">
            <div className="border-b border-[var(--border)] px-4 py-2 text-sm font-semibold">
              Members
            </div>
            {detail.members.length === 0 && (
              <p className="px-4 py-6 text-sm text-[var(--muted)]">
                No one from this AA has logged in yet.
              </p>
            )}
            <ul className="divide-y divide-[var(--border)]">
              {detail.members.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {m.leader_name || m.discord_username}
                      {m.prot_leader && <span className="ml-2 text-[10px] text-[var(--accent)]">leader</span>}
                      {m.prot_gov && (
                        <span className="ml-2 rounded bg-[var(--accent)]/20 px-1.5 py-0.5 text-[10px] text-[var(--accent)]">
                          prot gov
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      #{m.nation_id}
                      {m.nation_name ? ` · ${m.nation_name}` : ""} · @{m.discord_username}
                      {m.status !== "active" ? ` · ${m.status}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost shrink-0 text-xs"
                    disabled={busy}
                    onClick={() => void toggleLeader(m)}
                  >
                    {m.prot_leader ? "Remove leader" : "Make leader"}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost shrink-0 text-xs"
                    disabled={busy}
                    onClick={() => void toggleGov(m)}
                  >
                    {m.prot_gov ? "Revoke gov" : "Make gov"}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </main>
  );
}
