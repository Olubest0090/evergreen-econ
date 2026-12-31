"use client";

import { useState } from "react";

export default function PanelPoster() {
  const [channelId, setChannelId] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/prot/gov/panel-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId }),
      });
      const j = await res.json().catch(() => ({}));
      setMsg(res.ok ? "Panel posted" : j.error ?? "Failed");
    } catch {
      setMsg("No reply. Check the channel before trying again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg px-3 pt-2">
      <form onSubmit={submit} className="card space-y-2 !p-4">
        <p className="text-sm font-semibold">Discord panel</p>
        <p className="text-[10.5px] text-[var(--muted)]">
          Add the bot to your server, then paste the ID of a private gov channel.
        </p>
        <input
          className="w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm"
          inputMode="numeric"
          placeholder="Channel ID"
          value={channelId}
          onChange={(e) => setChannelId(e.target.value)}
          required
        />
        <button type="submit" className="btn w-full" disabled={busy}>Post panel</button>
        {msg && <p className="text-sm" role="status">{msg}</p>}
      </form>
    </div>
  );
}
