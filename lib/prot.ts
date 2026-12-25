import { db } from "@/lib/supabase";

export type Prot = { alliance_id: number; name: string; created_at: string };

export type ProtMember = {
  id: string;
  discord_id: string;
  discord_username: string;
  nation_id: number;
  nation_name: string | null;
  leader_name: string | null;
  status: string;
  prot_gov: boolean;
  last_login: string | null;
};

export type ProtDetail = {
  prot: Prot;
  members: ProtMember[];
  /** Sum of site balances for all members of this prot (resource → amount). */
  depositTotals: Record<string, number>;
  memberCount: number;
  govCount: number;
};

export async function listProts(): Promise<Prot[]> {
  const { data, error } = await db()
    .from("econ_prots")
    .select("alliance_id, name, created_at")
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []) as Prot[];
}

/** Alliance IDs registered as protectorates. */
export async function listProtAllianceIds(): Promise<number[]> {
  const { data, error } = await db().from("econ_prots").select("alliance_id");
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((r) => Number(r.alliance_id))
    .filter((n) => Number.isFinite(n) && n > 0);
}

export async function isProtAlliance(allianceId: number): Promise<boolean> {
  if (!Number.isFinite(allianceId) || allianceId <= 0) return false;
  const { data } = await db()
    .from("econ_prots")
    .select("alliance_id")
    .eq("alliance_id", allianceId)
    .maybeSingle();
  return !!data;
}

export async function getProtName(allianceId: number): Promise<string | null> {
  if (!Number.isFinite(allianceId) || allianceId <= 0) return null;
  const { data } = await db()
    .from("econ_prots")
    .select("name")
    .eq("alliance_id", allianceId)
    .maybeSingle();
  return data?.name ? String(data.name) : null;
}

export async function getProt(allianceId: number): Promise<Prot | null> {
  if (!Number.isFinite(allianceId) || allianceId <= 0) return null;
  const { data, error } = await db()
    .from("econ_prots")
    .select("alliance_id, name, created_at")
    .eq("alliance_id", allianceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Prot | null) ?? null;
}

/** Members + deposit totals for one protectorate. */
export async function getProtDetail(allianceId: number): Promise<ProtDetail | null> {
  const prot = await getProt(allianceId);
  if (!prot) return null;

  const { data: members, error: mErr } = await db()
    .from("econ_members")
    .select(
      "id, discord_id, discord_username, nation_id, nation_name, leader_name, status, prot_gov, last_login"
    )
    .eq("alliance_id", allianceId)
    .order("leader_name", { ascending: true });
  if (mErr) throw new Error(mErr.message);

  const list = (members ?? []).map((m) => ({
    id: String(m.id),
    discord_id: String(m.discord_id),
    discord_username: String(m.discord_username ?? ""),
    nation_id: Number(m.nation_id),
    nation_name: m.nation_name as string | null,
    leader_name: m.leader_name as string | null,
    status: String(m.status ?? "active"),
    prot_gov: !!m.prot_gov,
    last_login: (m.last_login as string | null) ?? null,
  }));

  const ids = list.map((m) => m.id);
  const depositTotals: Record<string, number> = {};
  if (ids.length) {
    const { data: bals } = await db()
      .from("econ_balances")
      .select("resource, balance")
      .in("member_id", ids);
    for (const b of bals ?? []) {
      const r = String(b.resource);
      const v = Number(b.balance) || 0;
      if (!v) continue;
      depositTotals[r] = Math.round(((depositTotals[r] ?? 0) + v) * 100) / 100;
    }
  }

  return {
    prot,
    members: list,
    depositTotals,
    memberCount: list.length,
    govCount: list.filter((m) => m.prot_gov).length,
  };
}

/**
 * Grant or revoke prot gov for a member of that alliance.
 * Never sets Evergreen staff.
 */
export async function setMemberProtGov(
  memberId: string,
  allianceId: number,
  protGov: boolean
): Promise<{ ok: true } | { error: string }> {
  const { data: mem, error } = await db()
    .from("econ_members")
    .select("id, alliance_id, staff")
    .eq("id", memberId)
    .maybeSingle();
  if (error) return { error: error.message };
  if (!mem) return { error: "Member not found" };
  if (Number(mem.alliance_id) !== Number(allianceId)) {
    return { error: "Member is not in that protectorate" };
  }

  const { error: upErr } = await db()
    .from("econ_members")
    .update({ prot_gov: !!protGov, staff: false })
    .eq("id", memberId)
    .eq("alliance_id", allianceId);
  if (upErr) return { error: upErr.message };
  return { ok: true };
}

/** Sum of site balances for all active members of a prot alliance. */
export async function getProtDepositTotals(allianceId: number): Promise<Record<string, number>> {
  const { data: members } = await db()
    .from("econ_members")
    .select("id")
    .eq("alliance_id", allianceId)
    .eq("status", "active");
  const ids = (members ?? []).map((m) => String(m.id));
  const totals: Record<string, number> = {};
  if (!ids.length) return totals;
  const { data: bals } = await db()
    .from("econ_balances")
    .select("member_id, resource, balance")
    .in("member_id", ids);
  for (const b of bals ?? []) {
    const r = String(b.resource);
    const v = Number(b.balance) || 0;
    if (!v) continue;
    totals[r] = Math.round(((totals[r] ?? 0) + v) * 100) / 100;
  }
  return totals;
}

/**
 * Pay a prot grant from the alliance site deposit pool.
 * Debits members with positive balances (largest first), credits the recipient,
 * marks the request paid. Fails if the pool is short on any resource.
 */
export async function payProtRequestFromDeposit(opts: {
  requestId: string;
  allianceId: number;
  actorDiscordId: string;
}): Promise<{ ok: true } | { error: string }> {
  const supa = db();
  const { data: req, error: rErr } = await supa
    .from("econ_requests")
    .select("id, kind, status, amounts, member_id, econ_members!inner(id, alliance_id, status)")
    .eq("id", opts.requestId)
    .maybeSingle();
  if (rErr) return { error: rErr.message };
  if (!req) return { error: "Request not found" };

  const mem = Array.isArray(req.econ_members) ? req.econ_members[0] : req.econ_members;
  if (!mem || Number((mem as { alliance_id?: number }).alliance_id) !== opts.allianceId) {
    return { error: "Request is not from this protectorate" };
  }
  if (!["pending", "approved"].includes(String(req.status))) {
    return { error: "Request is not open for payment" };
  }

  const amounts = (req.amounts ?? {}) as Record<string, number>;
  const needEntries = Object.entries(amounts).filter(([, v]) => Number(v) > 0);
  if (!needEntries.length) return { error: "Request has no amounts" };

  const { data: members } = await supa
    .from("econ_members")
    .select("id")
    .eq("alliance_id", opts.allianceId)
    .eq("status", "active");
  const memberIds = (members ?? []).map((m) => String(m.id));
  if (!memberIds.length) return { error: "No active members in this protectorate" };

  const { data: bals } = await supa
    .from("econ_balances")
    .select("member_id, resource, balance")
    .in("member_id", memberIds);

  const byRes = new Map<string, { member_id: string; balance: number }[]>();
  for (const b of bals ?? []) {
    const r = String(b.resource);
    const bal = Number(b.balance) || 0;
    if (bal <= 0) continue;
    const list = byRes.get(r) ?? [];
    list.push({ member_id: String(b.member_id), balance: bal });
    byRes.set(r, list);
  }
  for (const list of byRes.values()) {
    list.sort((a, b) => b.balance - a.balance);
  }

  for (const [res, need] of needEntries) {
    const avail = (byRes.get(res) ?? []).reduce((s, x) => s + x.balance, 0);
    if (avail + 1e-9 < need) {
      return {
        error: `Not enough ${res} in the prot deposit (have ${avail}, need ${need})`,
      };
    }
  }

  const recipientId = String(req.member_id);
  const ledgerRows: {
    member_id: string;
    resource: string;
    amount: number;
    kind: string;
    note: string;
    created_by: string;
  }[] = [];

  for (const [res, need] of needEntries) {
    let left = need;
    const holders = byRes.get(res) ?? [];
    for (const h of holders) {
      if (left <= 0) break;
      const take = Math.min(h.balance, left);
      if (take <= 0) continue;
      // Skip debit if source is the recipient (net zero on same row later)
      if (h.member_id !== recipientId) {
        ledgerRows.push({
          member_id: h.member_id,
          resource: res,
          amount: -take,
          kind: "adjustment",
          note: `Prot grant pay #${opts.requestId.slice(0, 8)}`,
          created_by: opts.actorDiscordId,
        });
      }
      left = Math.round((left - take) * 100) / 100;
    }
    // Credit recipient the full grant amount
    ledgerRows.push({
      member_id: recipientId,
      resource: res,
      amount: need,
      kind: "grant",
      note: `Prot grant paid #${opts.requestId.slice(0, 8)}`,
      created_by: opts.actorDiscordId,
    });
  }

  if (ledgerRows.length) {
    const { error: ledErr } = await supa.from("econ_ledger").insert(ledgerRows);
    if (ledErr) return { error: `Ledger failed: ${ledErr.message}` };
  }

  const { error: upErr } = await supa
    .from("econ_requests")
    .update({
      status: "paid",
      decided_at: new Date().toISOString(),
      paid_at: new Date().toISOString(),
      decision_note: "Paid from prot deposit",
    })
    .eq("id", opts.requestId)
    .in("status", ["pending", "approved"]);
  if (upErr) return { error: upErr.message };

  await supa.from("econ_audit_log").insert({
    actor_discord_id: opts.actorDiscordId,
    action: "prot_request_paid",
    details: { requestId: opts.requestId, allianceId: opts.allianceId, amounts },
  });

  return { ok: true };
}
