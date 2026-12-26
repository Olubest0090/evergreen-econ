"use client";

import { useEffect, useState } from "react";

export default function RecordingControl({ allianceId, name }: { allianceId: number; name: string }) {
  const [since, setSince] = useState<string | null | undefined>(undefined);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch(`/api/gov/prots/recording?id=${allianceId}`, { cache: "no-store" }).then(async (res) => {
      const json = await res.json().catch(() => ({}));
      if (res.ok) setSince(json.since);
      else setMsg(json.error || "Could not load");
    });
  }, [allianceId]);

  async function start() {
    if (!window.confirm(`Start recording ${name}'s deposits now? Earlier deposits won't be added.`)) return;
    setBusy(true);
    const res = await fetch("/api/gov/prots/recording", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allianceId }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) setSince(json.since);
    else setMsg(json.error || "Failed");
    setBusy(false);
  }

  return (
    <div className="mt-3">
      {msg && <p className="text-xs">{msg}</p>}
      {since === null && (
        <button type="button" className="btn w-full" disabled={busy} onClick={() => void start()}>
          Start recording now
        </button>
      )}
      {since && (
        <p className="text-xs text-[var(--muted)]">Recording deposits since {new Date(since).toLocaleString()}</p>
      )}
    </div>
  );
}
