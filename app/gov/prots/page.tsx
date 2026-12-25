"use client";
import { useCallback, useEffect, useState } from "react";

type Prot = { alliance_id: number; name: string };

export default function ProtsPage() {
  const [prots, setProts] = useState<Prot[]>([]);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/gov/prots", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) setProts(json.prots);
    else setMsg(json.error ?? "Could not load");
  }, []);

  useEffect(() => { load(); }, [load]);

  async function send(url: string, init: RequestInit) {
    const res = await fetch(url, init);
    const json = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Saved" : json.error ?? "Failed");
    if (res.ok) await load();
    return res.ok;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const ok = await send("/api/gov/prots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allianceId: id, name }),
    });
    if (ok) { setId(""); setName(""); }
  }

  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: 16 }}>
      <h1>Protectorates</h1>
      <form onSubmit={add} style={{ display: "grid", gap: 8 }}>
        <input inputMode="numeric" placeholder="Alliance ID" value={id} onChange={(e) => setId(e.target.value)} />
        <input placeholder="Alliance name" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit">Add prot</button>
      </form>
      <p role="status">{msg}</p>
      {prots.map((p) => (
        <div key={p.alliance_id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0" }}>
          <span>{p.name} (#{p.alliance_id})</span>
          <button onClick={() => send(`/api/gov/prots?id=${p.alliance_id}`, { method: "DELETE" })}>Remove</button>
        </div>
      ))}
    </main>
  );
}
