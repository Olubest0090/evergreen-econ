"use client";

import { useEffect, useState } from "react";
import { RESOURCES, LABEL, fmt } from "@/lib/resources";

type View = "overview" | "warchest" | "audit";
type Amounts = Record<string, number>;
type Data = {
  members?: number;
  pending?: number;
  held?: Amounts;
  offshored?: Amounts;
  available?: Amounts;
  worth?: string | null;
  deposits?: Amounts;
  grants?: Amounts;
  withdrawn?: Amounts;
  rule?: { base: Amounts; per_city: Amounts };
  targetActive?: boolean;
  total?: number;
  under?: { nationId: number; leader: string | null; cities: number; missing: Amounts }[];
  notRegistered?: string[];
};

const TITLE = { overview: "Overview", warchest: "Warchest", audit: "Audit" };

const list = (a?: Amounts) =>
  Object.entries(a ?? {})
    .filter(([, v]) => v !== 0)
    .map(([k, v]) => `${LABEL[k] || k} ${fmt(v)}`)
    .join(" · ") || "None";

export default function PanelClient({ view }: { view: View }) {
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  useEffect(() => {
    void (async () => {
      const res = await fetch(`/api/prot/gov/panel?a=${view}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setMsg(json.error ?? "Could not load");
      setData(json);
      if (json.rule) {
        const f: Record<string, string> = {};
        for (const r of RESOURCES) {
          if (json.rule.base[r]) f[`base:${r}`] = String(json.rule.base[r]);
          if (json.rule.per_city[r]) f[`per_city:${r}`] = String(json.rule.per_city[r]);
        }
        setForm(f);
      }
    })();
  }, [view]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const pick = (prefix: string) =>
      Object.fromEntries(
        RESOURCES.map((r) => [r, (form[`${prefix}:${r}`] ?? "").trim()] as const).filter(([, v]) => v)
      );
    const res = await fetch("/api/prot/gov/panel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ base: pick("base"), per_city: pick("per_city") }),
    });
    const json = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Saved" : json.error ?? "Failed");
  }

  return (
    <main className="mx-auto max-w-lg space-y-3 px-3 pb-10 pt-2">
      <h1 className="text-xl font-bold">
        <span className="grad-text">{TITLE[view]}</span>
      </h1>
      {msg && (
        <p className="rounded-xl border border-[var(--border)] bg-black/20 px-3 py-2 text-sm" role="status">
          {msg}
        </p>
      )}
      {!data && !msg && <p className="text-sm text-[var(--muted)]">Loading…</p>}

      {data && view === "overview" && (
        <>
          <div className="card !p-4 text-sm">
            {data.members} members · {data.pending} pending requests
          </div>
          <div className="card !p-4">
            <p className="text-sm text-[var(--muted)]">Total market value of member balances</p>
            <p className="text-xl font-bold">{data.worth ?? "Market prices unavailable"}</p>
          </div>
          {(
            [
              ["Member balances", data.held],
              ["Offshored to Evergreen", data.offshored],
              ["Still available to withdraw", data.available],
              ["Deposited, last 30 days", data.deposits],
              ["Grants and support paid, last 30 days", data.grants],
              ["Withdrawn, last 30 days", data.withdrawn],
            ] as const
          ).map(([label, amounts]) => (
            <div key={label} className="card !p-4">
              <p className="text-sm font-semibold">{label}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">{list(amounts)}</p>
            </div>
          ))}
        </>
      )}

      {data && view === "warchest" && (
        <form onSubmit={save} className="card space-y-2 !p-4">
          <div className="grid grid-cols-3 gap-2 text-xs text-[var(--muted)]">
            <span>Resource</span>
            <span>Base</span>
            <span>Per city</span>
          </div>
          {RESOURCES.map((r) => (
            <div key={r} className="grid grid-cols-3 items-center gap-2">
              <span className="text-sm">{LABEL[r]}</span>
              {["base", "per_city"].map((p) => (
                <input
                  key={p}
                  aria-label={`${LABEL[r]} ${p}`}
                  className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-2 py-1.5 text-sm"
                  value={form[`${p}:${r}`] ?? ""}
                  onChange={(e) => setForm({ ...form, [`${p}:${r}`]: e.target.value })}
                />
              ))}
            </div>
          ))}
          <button type="submit" className="btn w-full">
            Save targets
          </button>
        </form>
      )}

      {data && view === "audit" && (
        <>
          {!data.targetActive && (
            <p className="text-sm text-[var(--muted)]">Set warchest targets first.</p>
          )}
          <div className="card !p-4">
            <p className="text-sm font-semibold">
              Under target: {data.under?.length} of {data.total}
            </p>
            {data.under?.map((m) => (
              <div key={m.nationId} className="mt-2 text-sm">
                <p>
                  {m.leader} (#{m.nationId}) · {m.cities} cities
                </p>
                <p className="text-[var(--muted)]">Short: {list(m.missing)}</p>
              </div>
            ))}
          </div>
          <div className="card !p-4">
            <p className="text-sm font-semibold">Not on the site: {data.notRegistered?.length}</p>
            <p className="mt-1 text-sm text-[var(--muted)]">{data.notRegistered?.join(", ") || "None"}</p>
          </div>
        </>
      )}
    </main>
  );
}
