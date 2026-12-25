"use client";

import { useCallback, useEffect, useState } from "react";
import { RESOURCES, LABEL, fmt } from "@/lib/resources";

type Member = {
  discord_username: string;
  nation_id: number;
  leader_name: string | null;
} | null;

type Req = {
  id: string;
  kind: string;
  status: string;
  amounts: Record<string, number>;
  purpose: string | null;
  decision_note: string | null;
  created_at: string;
  econ_members: Member;
};

type Overview = {
  allianceId: number;
  name: string;
  depositTotals: Record<string, number>;
  pendingCount: number;
};

const who = (m: Member) =>
  m ? `${m.leader_name ?? m.discord_username} (#${m.nation_id})` : "?";

function amountsLine(a: Record<string, number>) {
  return Object.entries(a || {})
    .filter(([, v]) => v)
    .map(([k, v]) => `${LABEL[k] || k} ${k === "money" ? "$" : ""}${fmt(v)}`)
    .join(" · ");
}

export default function ProtGovClient() {
  const [tab, setTab] = useState<"requests" | "deposit" | "members">("requests");
  const [sub, setSub] = useState("pending");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [members, setMembers] = useState<
    {
      id: string;
      discord_username: string;
      nation_id: number;
      nation_name: string | null;
      leader_name: string | null;
      status: string;
      prot_gov: boolean;
    }[] | null
  >(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/prot/gov?a=overview", { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setOverview(j as Overview);
  }, []);

  const loadReqs = useCallback(async () => {
    const res = await fetch(`/api/prot/gov?a=requests&status=${sub}`, { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setReqs(j.requests ?? []);
    else setMsg(j.error ?? "Could not load");
  }, [sub]);

  const loadMembers = useCallback(async () => {
    const res = await fetch("/api/prot/gov?a=members", { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setMembers(j.members ?? []);
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab === "requests") void loadReqs();
    if (tab === "members") void loadMembers();
    if (tab === "deposit") void loadOverview();
  }, [tab, sub, loadReqs, loadMembers, loadOverview]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/prot/gov", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(j.error ?? "Failed");
        return false;
      }
      setMsg("Done");
      await Promise.all([loadReqs(), loadOverview()]);
      return true;
    } finally {
      setBusy(false);
    }
  }

  const depositLines = overview
    ? RESOURCES.filter((r) => (overview.depositTotals[r] ?? 0) !== 0)
    : [];

  return (
    <main className="mx-auto max-w-lg space-y-3 px-3 pb-12 pt-2">
      <div>
        <h1 className="text-xl font-bold">
          <span className="grad-text">Prot gov</span>
        </h1>
        <p className="text-sm text-[var(--muted)]">
          {overview?.name ?? "…"} · approve grants from your alliance deposit
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["requests", "Requests"],
            ["deposit", "Deposit"],
            ["members", "Members"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={tab === k ? "btn text-xs" : "btn-ghost text-xs"}
            onClick={() => setTab(k)}
          >
            {label}
            {k === "requests" && overview && overview.pendingCount > 0
              ? ` (${overview.pendingCount})`
              : ""}
          </button>
        ))}
      </div>

      {msg && (
        <p className="rounded-xl border border-[var(--border)] bg-black/20 px-3 py-2 text-sm" role="status">
          {msg}
        </p>
      )}

      {tab === "deposit" && (
        <div className="card !p-4">
          <p className="text-sm font-semibold">Alliance site deposit</p>
          <p className="mt-1 text-[10.5px] text-[var(--muted)]">
            Sum of member balances on this site. Grants are paid from this pool.
          </p>
          {depositLines.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--muted)]">No balances yet.</p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 gap-1 text-sm">
              {depositLines.map((r) => (
                <li key={r} className="rounded-lg bg-black/25 px-2 py-1">
                  <span className="text-[var(--muted)]">{LABEL[r] || r}</span>{" "}
                  <span className="font-medium">
                    {r === "money" ? "$" : ""}
                    {fmt(overview!.depositTotals[r])}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "members" && (
        <div className="card !p-0 overflow-hidden">
          {!members && <p className="p-4 text-sm text-[var(--muted)]">Loading…</p>}
          <ul className="divide-y divide-[var(--border)]">
            {(members ?? []).map((m) => (
              <li key={m.id} className="px-4 py-3 text-sm">
                <p className="font-medium">
                  {m.leader_name || m.discord_username}
                  {m.prot_gov && (
                    <span className="ml-2 text-[10px] text-[var(--accent)]">gov</span>
                  )}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  #{m.nation_id}
                  {m.nation_name ? ` · ${m.nation_name}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === "requests" && (
        <>
          <div className="flex gap-2 text-xs">
            {(["pending", "approved", "history"] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={sub === s ? "btn text-xs" : "btn-ghost text-xs"}
                onClick={() => setSub(s)}
              >
                {s === "pending" ? "Pending" : s === "approved" ? "Approved" : "History"}
              </button>
            ))}
          </div>

          {!reqs && <p className="text-sm text-[var(--muted)]">Loading…</p>}
          {reqs?.length === 0 && (
            <p className="text-sm text-[var(--muted)]">Nothing here.</p>
          )}
          <div className="space-y-2">
            {(reqs ?? []).map((r) => (
              <div key={r.id} className="card !p-3 space-y-1">
                <div className="flex justify-between gap-2 text-sm">
                  <span className="font-semibold capitalize">{r.kind}</span>
                  <span className="text-[10.5px] text-[var(--muted)]">{r.status}</span>
                </div>
                <p className="text-sm">{who(r.econ_members)}</p>
                <p className="text-sm">{amountsLine(r.amounts)}</p>
                {r.purpose && (
                  <p className="text-xs text-[var(--muted)]">{r.purpose}</p>
                )}
                <p className="text-[10.5px] text-[var(--muted)]">
                  {new Date(r.created_at).toLocaleString()}
                </p>
                {r.status === "pending" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn text-xs"
                      disabled={busy}
                      onClick={() => void post({ action: "pay", requestId: r.id })}
                    >
                      Approve &amp; pay from deposit
                    </button>
                    <button
                      type="button"
                      className="btn-ghost text-xs"
                      disabled={busy}
                      onClick={() =>
                        void post({ action: "decide", requestId: r.id, decision: "approve" })
                      }
                    >
                      Approve only
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-danger text-xs"
                      disabled={busy}
                      onClick={() =>
                        void post({ action: "decide", requestId: r.id, decision: "deny" })
                      }
                    >
                      Deny
                    </button>
                  </div>
                )}
                {r.status === "approved" && (
                  <button
                    type="button"
                    className="btn mt-2 text-xs"
                    disabled={busy}
                    onClick={() => void post({ action: "pay", requestId: r.id })}
                  >
                    Pay from deposit
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
