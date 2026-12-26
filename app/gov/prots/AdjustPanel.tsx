"use client";

import { useEffect, useState } from "react";
import { RESOURCES, LABEL } from "@/lib/resources";

type Prot = { alliance_id: number; name: string };
type Member = { id: string; discord_username: string; nation_id: number; leader_name: string | null };

const field = "w-full rounded-lg border border-[var(--border)] bg-black/30 px-3 py-2 text-sm";

export default function AdjustPanel() {
  const [prots, setProts] = useState<Prot[]>([]);
  const [prot, setProt] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [member, setMember] = useState("");
  const [resource, setResource] = useState("money");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/gov/prots", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setProts(j.prots ?? []))
      .catch(() => setMsg("Could not load"));
  }, []);

  useEffect(() => {
    setMember("");
    setMembers([]);
    if (!prot) return;
    let live = true;
    fetch(`/api/gov/prots?id=${prot}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => live && setMembers(j.members ?? []))
      .catch(() => live && setMsg("Could not load members"));
    return () => {
      live = false;
    };
  }, [prot]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/gov/prots/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allianceId: prot, memberId: member, resource, amount, note }),
      });
      const j = await res.json().catch(() => ({}));
      setMsg(res.ok ? "Saved" : j.error ?? "Failed");
      if (res.ok) {
        setAmount("");
        setNote("");
      }
    } catch {
      setMsg("No reply. Check the balance before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-3 pt-2">
      <form onSubmit={submit} className="card space-y-2 !p-4">
        <p className="text-sm font-semibold">Add / subtract member deposit</p>
        <select className={field} value={prot} onChange={(e) => setProt(e.target.value)} required>
          <option value="">Select protectorate</option>
          {prots.map((p) => (
            <option key={p.alliance_id} value={p.alliance_id}>{p.name}</option>
          ))}
        </select>
        <select className={field} value={member} onChange={(e) => setMember(e.target.value)} required>
          <option value="">Select member</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.leader_name || m.discord_username} (#{m.nation_id})
            </option>
          ))}
        </select>
        <select className={field} value={resource} onChange={(e) => setResource(e.target.value)}>
          {RESOURCES.map((r) => (
            <option key={r} value={r}>{LABEL[r]}</option>
          ))}
        </select>
        <input className={field} placeholder="Amount (5m or -250k)" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        <input className={field} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="submit" className="btn w-full" disabled={busy || !member}>Save adjustment</button>
        {msg && <p className="text-sm" role="status">{msg}</p>}
      </form>
    </div>
  );
}
