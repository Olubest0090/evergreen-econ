"use client";

import { useEffect, useState } from "react";

export default function RecordingButton() {
  const [since, setSince] = useState<string | null | undefined>(undefined);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(method: "GET" | "POST") {
    const res = await fetch("/api/prot/gov/recording", { method, cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) setSince(json.since);
    else setMsg(json.error || "Failed");
  }

  useEffect(() => {
    void call("GET");
  }, []);

  async function start() {
    if (!window.confirm("Start recording alliance deposits now? Earlier deposits won't be added.")) return;
    setBusy(true);
    await call("POST");
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-lg px-3 pt-2">
      {msg && <p className="text-xs">{msg}</p>}
      {since === null && (
        <div className="card !p-3">
          <p className="text-xs text-[var(--muted)]">Alliance deposits are not being recorded yet.</p>
          <button type="button" className="btn mt-2 w-full" disabled={busy} onClick={() => void start()}>
            Start recording now
          </button>
        </div>
      )}
      {since && (
        <p className="text-xs text-[var(--muted)]">Recording deposits since {new Date(since).toLocaleString()}</p>
      )}
    </div>
  );
}
