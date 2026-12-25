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

type MemRow = {
  id: string;
  discord_username: string;
  nation_id: number;
  nation_name: string | null;
  leader_name: string | null;
  status: string;
  prot_gov: boolean;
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
  const [tab, setTab] = useState<
    "requests" | "evergreen" | "deposit" | "members" | "adjust"
  >("requests");
  const [sub, setSub] = useState("pending");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [egReqs, setEgReqs] = useState<Req[] | null>(null);
  const [members, setMembers] = useState<MemRow[] | null>(null);
  const [balances, setBalances] = useState<
    { member_id: string; resource: string; balance: number }[]
  >([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // Evergreen request form
  const [egKind, setEgKind] = useState<"prot_loan" | "prot_grant" | "prot_offshore">(
    "prot_loan"
  );
  const [egPurpose, setEgPurpose] = useState("");
  const [egAmounts, setEgAmounts] = useState<Record<string, string>>({});

  // Adjust form
  const [adjMember, setAdjMember] = useState("");
  const [adjResource, setAdjResource] = useState("money");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjNote, setAdjNote] = useState("");

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/prot/gov?a=overview", { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setOverview(j as Overview);
  }, []);

  const loadReqs = useCallback(async () => {
    const res = await fetch(`/api/prot/gov?a=requests&status=${sub}`, {
      cache: "no-store",
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setReqs(j.requests ?? []);
    else setMsg(j.error ?? "Could not load");
  }, [sub]);

  const loadEg = useCallback(async () => {
    const res = await fetch(`/api/prot/gov?a=requests&status=to_evergreen`, {
      cache: "no-store",
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setEgReqs(j.requests ?? []);
  }, []);

  const loadMembers = useCallback(async () => {
    const res = await fetch("/api/prot/gov?a=members", { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) {
      setMembers(j.members ?? []);
      setBalances(j.balances ?? []);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab === "requests") void loadReqs();
    if (tab === "evergreen") {
      void loadEg();
      void loadOverview();
    }
    if (tab === "members" || tab === "adjust") void loadMembers();
    if (tab === "deposit") void loadOverview();
  }, [tab, sub, loadReqs, loadEg, loadMembers, loadOverview]);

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
      await Promise.all([loadReqs(), loadOverview(), loadEg(), loadMembers()]);
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function submitEvergreen(e: React.FormEvent) {
    e.preventDefault();
    const amounts: Record<string, number> = {};
    for (const [k, v] of Object.entries(egAmounts)) {
      const n = Number(String(v).replace(/,/g, ""));
      if (n > 0) amounts[k] = n;
    }
    // Allow k/m/b via server parse? cleanAmounts expects numbers — send numeric only from form
    // Client can leave plain numbers; server uses cleanAmounts
    const ok = await post({
      action: "request_evergreen",
      kind: egKind,
      amounts,
      purpose: egPurpose,
    });
    if (ok) {
      setEgPurpose("");
      setEgAmounts({});
    }
  }

  async function submitAdjust(e: React.FormEvent) {
    e.preventDefault();
    await post({
      action: "adjust",
      memberId: adjMember,
      resource: adjResource,
      amount: adjAmount,
      note: adjNote,
    });
  }

  const depositLines = overview
    ? RESOURCES.filter((r) => (overview.depositTotals[r] ?? 0) !== 0)
    : [];

  const balFor = (memberId: string) =>
    balances
      .filter((b) => b.member_id === memberId && Number(b.balance) !== 0)
      .map((b) => `${LABEL[b.resource] || b.resource} ${fmt(Number(b.balance))}`)
      .join(" · ");

  return (
    <main className="mx-auto max-w-lg space-y-3 px-3 pb-12 pt-2">
      <div>
        <h1 className="text-xl font-bold">
          <span className="grad-text">Prot gov</span>
        </h1>
        <p className="text-sm text-[var(--muted)]">
          {overview?.name ?? "…"} · your alliance only — not Evergreen staff tools
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["requests", "Member requests"],
            ["evergreen", "Ask Evergreen"],
            ["deposit", "Deposit"],
            ["members", "Members"],
            ["adjust", "Adjust"],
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
        <p
          className="rounded-xl border border-[var(--border)] bg-black/20 px-3 py-2 text-sm"
          role="status"
        >
          {msg}
        </p>
      )}

      {tab === "deposit" && (
        <div className="card !p-4">
          <p className="text-sm font-semibold">Alliance site deposit</p>
          <p className="mt-1 text-[10.5px] text-[var(--muted)]">
            Sum of member balances on this site. Grants and offshore holds come from here.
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

      {tab === "evergreen" && (
        <div className="space-y-3">
          <form onSubmit={submitEvergreen} className="card space-y-2 !p-4">
            <p className="text-sm font-semibold">Request from Evergreen</p>
            <p className="text-[10.5px] text-[var(--muted)]">
              Loan / grant goes to Evergreen staff inbox. Offshore holds amounts from your deposit
              first, then Evergreen moves them in-game to their offshore.
            </p>
            <select
              className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
              value={egKind}
              onChange={(e) =>
                setEgKind(e.target.value as "prot_loan" | "prot_grant" | "prot_offshore")
              }
            >
              <option value="prot_loan">Loan from Evergreen</option>
              <option value="prot_grant">Grant from Evergreen</option>
              <option value="prot_offshore">Offshore to Evergreen offshore</option>
            </select>
            <textarea
              className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
              placeholder="Purpose"
              value={egPurpose}
              onChange={(e) => setEgPurpose(e.target.value)}
              required
              rows={2}
            />
            <div className="grid grid-cols-2 gap-2">
              {RESOURCES.map((r) => (
                <label key={r} className="text-xs">
                  <span className="text-[var(--muted)]">{LABEL[r]}</span>
                  <input
                    className="mt-0.5 w-full rounded border border-[var(--border)] bg-black/30 px-2 py-1"
                    inputMode="decimal"
                    placeholder="0"
                    value={egAmounts[r] ?? ""}
                    onChange={(e) =>
                      setEgAmounts((prev) => ({ ...prev, [r]: e.target.value }))
                    }
                  />
                </label>
              ))}
            </div>
            <button type="submit" className="btn w-full" disabled={busy}>
              Submit to Evergreen
            </button>
          </form>

          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">Open with Evergreen</p>
            {!egReqs && <p className="text-sm text-[var(--muted)]">Loading…</p>}
            {egReqs?.length === 0 && (
              <p className="text-sm text-[var(--muted)]">None open.</p>
            )}
            <div className="space-y-2">
              {(egReqs ?? []).map((r) => (
                <div key={r.id} className="card !p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="font-semibold">{r.kind.replace("prot_", "")}</span>
                    <span className="text-[10.5px] text-[var(--muted)]">{r.status}</span>
                  </div>
                  <p>{amountsLine(r.amounts)}</p>
                  {r.purpose && <p className="text-xs text-[var(--muted)]">{r.purpose}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "adjust" && (
        <form onSubmit={submitAdjust} className="card space-y-2 !p-4">
          <p className="text-sm font-semibold">Add / subtract member deposit</p>
          <p className="text-[10.5px] text-[var(--muted)]">
            Only members of your alliance. Use negative amounts to subtract (e.g. -250k).
          </p>
          <select
            className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
            value={adjMember}
            onChange={(e) => setAdjMember(e.target.value)}
            required
          >
            <option value="">Select member</option>
            {(members ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.leader_name || m.discord_username} (#{m.nation_id})
              </option>
            ))}
          </select>
          <select
            className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
            value={adjResource}
            onChange={(e) => setAdjResource(e.target.value)}
          >
            {RESOURCES.map((r) => (
              <option key={r} value={r}>
                {LABEL[r]}
              </option>
            ))}
          </select>
          <input
            className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
            placeholder="Amount (5m or -250k)"
            value={adjAmount}
            onChange={(e) => setAdjAmount(e.target.value)}
            required
          />
          <input
            className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
            placeholder="Note (optional)"
            value={adjNote}
            onChange={(e) => setAdjNote(e.target.value)}
          />
          <button type="submit" className="btn w-full" disabled={busy || !adjMember}>
            Save adjustment
          </button>
        </form>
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
                {balFor(m.id) && (
                  <p className="mt-1 text-[10.5px] text-[var(--muted)]">{balFor(m.id)}</p>
                )}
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
                        void post({
                          action: "decide",
                          requestId: r.id,
                          decision: "approve",
                        })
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
