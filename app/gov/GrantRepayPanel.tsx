"use client";

import { useEffect, useState } from "react";

export default function GrantRepayPanel() {
  const [taxId, setTaxId] = useState("");
  const [taxId2, setTaxId2] = useState("");
  const [defaultTaxId, setDefaultTaxId] = useState("");
  const [autoRemove, setAutoRemove] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<number[]>([]);

  async function load() {
    try {
      const r = await fetch("/api/gov/grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "repay_status" }),
      });
      const j = await r.json();
      const ids: number[] = Array.isArray(j.settings?.tax_ids)
        ? j.settings.tax_ids.map(Number).filter((n: number) => n > 0)
        : j.settings?.tax_id
          ? [Number(j.settings.tax_id)]
          : [];
      if (ids.length) {
        setCurrent(ids);
        setTaxId(String(ids[0] ?? ""));
        setTaxId2(ids[1] != null ? String(ids[1]) : "");
      }
      if (j.settings?.default_tax_id) setDefaultTaxId(String(j.settings.default_tax_id));
      if (j.settings?.auto_remove) setAutoRemove(true);
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      const tax_ids = [taxId, taxId2]
        .map((s) => Number(String(s).trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (!tax_ids.length) throw new Error("Enter at least one tax ID");
      const r = await fetch("/api/gov/grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_repay_tax",
          tax_id: tax_ids[0],
          tax_ids,
          default_tax_id: defaultTaxId ? Number(defaultTaxId) : null,
          auto_remove: autoRemove,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Failed");
      const saved: number[] = j.tax_ids || [j.tax_id];
      setMsg(`Repayment tax ID(s) set to ${saved.join(", ")}`);
      setCurrent(saved.map(Number));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function migrate() {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/gov/grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "migrate_repay" }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Failed");
      setMsg(`Migrated ${j.updated ?? 0} active grants into repayment tracking`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function backfill() {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/gov/grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "backfill_request_grants" }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Backfill failed");
      setMsg(
        `Imported ${j.created ?? 0} paid grants for the progress bar (${j.skipped ?? 0} already tracked)`
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function syncNow() {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/gov/grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_repay_sync", resetCursor: true }),
      });
      const j = await r.json();
      if (j.ok === false) throw new Error(j.error || j.errors?.[0] || "Sync failed");
      setMsg(
        `Sync: on-tax ${j.onTax ?? 0}, taxrecs ${j.bankrecsSeen ?? 0}, applied ${j.applied ?? 0}, value ~$${Number(j.valueApplied || 0).toLocaleString()}, grants ${j.grantsTouched ?? 0}`
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Grant repayment tax</h2>
      <p className="text-xs text-[var(--muted)]">
        Members pay down grants while they are on <strong>any</strong> of these in-game tax IDs
        (e.g. your 50/50 and 100/100 brackets). Tax collected on either ID counts toward the bar.
        If they are on neither, the progress bar freezes.
      </p>
      {current.length > 0 && (
        <p className="text-xs">
          Current tax ID(s):{" "}
          <span className="font-mono font-bold">{current.join(", ")}</span>
        </p>
      )}
      <input
        className="input"
        inputMode="numeric"
        placeholder="Tax ID #1 (e.g. 50/50 bracket)"
        value={taxId}
        onChange={(e) => setTaxId(e.target.value)}
      />
      <input
        className="input"
        inputMode="numeric"
        placeholder="Tax ID #2 optional (e.g. 100/100 bracket)"
        value={taxId2}
        onChange={(e) => setTaxId2(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn"
          disabled={busy || !taxId.trim()}
          onClick={() => void save()}
        >
          Save tax ID(s)
        </button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => void migrate()}>
          Migrate all active grants
        </button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => void syncNow()}>
          Run repay sync now
        </button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => void backfill()}>
          Import paid grants → bar
        </button>
      </div>
      {msg && <p className="text-xs">{msg}</p>}
    </div>
  );
}
