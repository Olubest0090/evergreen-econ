"use client";

import { useCallback, useEffect, useState } from "react";

export default function KeyClient() {
  const [status, setStatus] = useState<{ set: boolean; updatedAt: string | null } | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/prot/leader/key", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) setStatus(json);
    else setMsg(json.error ?? "Could not load");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(init: RequestInit, done: string) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/prot/leader/key", init);
      const json = await res.json().catch(() => ({}));
      setMsg(res.ok ? done : json.error ?? "Failed");
      if (res.ok) {
        setApiKey("");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg space-y-4 px-3 pb-10 pt-2">
      <h1 className="text-xl font-bold">
        <span className="grad-text">Alliance API key</span>
      </h1>
      <p className="text-sm text-[var(--muted)]">
        The key is stored encrypted and is never shown again on this site.
      </p>
      {msg && (
        <p className="rounded-xl border border-[var(--border)] bg-black/20 px-3 py-2 text-sm" role="status">
          {msg}
        </p>
      )}
      <form
        className="card space-y-2 !p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send(
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ apiKey }),
            },
            "Key saved"
          );
        }}
      >
        <p className="text-sm font-semibold">
          {status === null ? "Loading…" : status.set ? "Key saved ✓" : "No key saved"}
        </p>
        <input
          type="password"
          autoComplete="off"
          className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
          placeholder={status?.set ? "Paste a new key to replace it" : "Paste your P&W API key"}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          required
        />
        <button type="submit" className="btn w-full" disabled={busy}>
          {status?.set ? "Replace key" : "Save key"}
        </button>
        {status?.set && (
          <button
            type="button"
            className="btn-ghost btn-danger w-full text-xs"
            disabled={busy}
            onClick={() => {
              if (confirm("Remove the saved key?")) void send({ method: "DELETE" }, "Key removed");
            }}
          >
            Remove key
          </button>
        )}
      </form>
    </main>
  );
}
