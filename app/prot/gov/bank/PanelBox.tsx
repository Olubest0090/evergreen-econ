"use client";

import { useState } from "react";

export default function PanelBox() {
  const [channelId, setChannelId] = useState("");
  const [msg, setMsg] = useState("");

  async function post() {
    setMsg("Posting…");
    const res = await fetch("/api/prot/gov/panel-post", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId }),
    });
    const json = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Posted. Check Discord." : json.error ?? "Failed");
  }

  return (
    <div className="mx-auto max-w-lg px-3 pb-10">
      <div className="card space-y-2 !p-4 text-sm">
        <p className="font-semibold">Discord control panel</p>
        <input className="input" inputMode="numeric" placeholder="Discord channel ID" value={channelId}
          onChange={(e) => setChannelId(e.target.value)} />
        <button type="button" className="btn w-full" onClick={() => void post()}>Post panel to Discord</button>
        {msg && <p className="text-xs">{msg}</p>}
      </div>
    </div>
  );
}
