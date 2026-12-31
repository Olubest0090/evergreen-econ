import { db } from "@/lib/supabase";
import { syncProtOffshore } from "@/lib/protOffshore";

export type Backing = {
  offshored: Record<string, number>;
  used: Record<string, number>;
  available: Record<string, number>;
};

const add = (t: Record<string, number>, amounts: unknown) => {
  for (const [k, v] of Object.entries((amounts ?? {}) as Record<string, number>)) {
    t[k] = Math.round(((t[k] ?? 0) + (Number(v) || 0)) * 100) / 100;
  }
};

/**
 * What a prot may withdraw from Evergreen's offshore:
 * confirmed offshore transfers plus Evergreen loans/grants, minus what has been
 * withdrawn, sent or collected back.
 * Throws on a read error so callers fail closed.
 */
export async function getProtBacking(allianceId: number, sync = true): Promise<Backing> {
  if (sync) await syncProtOffshore().catch((e) => console.error("prot offshore sync:", e));
  const supa = db();
  const offshored: Record<string, number> = {};
  const used: Record<string, number> = {};

  const sent = await supa
    .from("econ_requests")
    .select("amounts")
    .eq("kind", "prot_offshore")
    .eq("status", "paid")
    .like("purpose", `[Prot #${allianceId}]%`)
    .limit(5000);
  if (sent.error) throw new Error(sent.error.message);
  for (const r of sent.data ?? []) add(offshored, r.amounts);

  const detected = await supa
    .from("econ_prot_offshore")
    .select("amounts")
    .eq("alliance_id", allianceId)
    .limit(10000);
  if (detected.error) throw new Error(detected.error.message);
  for (const r of detected.data ?? []) add(offshored, r.amounts);

  // Loans and grants stay in our offshore as the prot's deposit; collecting takes them back
  const debts = await supa
    .from("econ_prot_debts")
    .select("amounts, status")
    .eq("alliance_id", allianceId)
    .limit(10000);
  if (debts.error) throw new Error(debts.error.message);
  for (const d of debts.data ?? []) {
    add(offshored, d.amounts);
    if (d.status === "collected") add(used, d.amounts);
  }

  const members = await supa.from("econ_members").select("id").eq("alliance_id", allianceId);
  if (members.error) throw new Error(members.error.message);
  const ids = (members.data ?? []).map((m) => String(m.id));
  if (ids.length) {
    const wds = await supa
      .from("econ_withdrawals")
      .select("amounts")
      .in("member_id", ids)
      .not("status", "in", "(failed,denied,cancelled)")
      .limit(10000);
    if (wds.error) throw new Error(wds.error.message);
    for (const w of wds.data ?? []) add(used, w.amounts);
  }

  // Leader sends and disbursements from our offshore also use up their funds
  const spent = await supa
    .from("econ_prot_sends")
    .select("amounts")
    .eq("alliance_id", allianceId)
    .in("kind", ["send", "disburse"])
    .in("status", ["sending", "sent", "unknown"])
    .limit(10000);
  if (spent.error) throw new Error(spent.error.message);
  for (const s of spent.data ?? []) add(used, s.amounts);

  const available: Record<string, number> = {};
  for (const k of new Set([...Object.keys(offshored), ...Object.keys(used)])) {
    available[k] = Math.round(((offshored[k] ?? 0) - (used[k] ?? 0)) * 100) / 100;
  }
  return { offshored, used, available };
}
