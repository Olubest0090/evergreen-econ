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
  prot_leader: boolean;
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

export type LedgerRow = {
  member_id: string;
  resource: string;
  amount: number;
  kind: string;
  note: string;
  created_by: string;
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
      "id, discord_id, discord_username, nation_id, nation_name, leader_name, status, prot_gov, prot_leader, last_login"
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
    prot_leader: !!m.prot_leader,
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
    .update({ prot_gov: !!protGov, staff: false, ...(protGov ? {} : { prot_leader: false }) })
    .eq("id", memberId)
    .eq("alliance_id", allianceId);
  if (upErr) return { error: upErr.message };
  return { ok: true };
}

/** One leader per prot. Changing the leader deletes the stored API key. */
export async function setMemberProtLeader(
  memberId: string,
  allianceId: number,
  leader: boolean
): Promise<{ ok: true } | { error: string }> {
  const supa = db();
  const { data: mem, error } = await supa
    .from("econ_members")
    .select("id, alliance_id, status")
    .eq("id", memberId)
    .maybeSingle();
  if (error) return { error: error.message };
  if (!mem || Number(mem.alliance_id) !== allianceId) {
    return { error: "Member is not in that protectorate" };
  }
  if (leader && mem.status !== "active") return { error: "That member is not active" };

  const wipe = await supa.from("econ_prot_secrets").delete().eq("alliance_id", allianceId);
  if (wipe.error) return { error: wipe.error.message };

  const cleared = leader
    ? await supa.from("econ_members").update({ prot_leader: false }).eq("alliance_id", allianceId)
    : null;
  if (cleared?.error) return { error: cleared.error.message };

  const { error: upErr } = await supa
    .from("econ_members")
    .update(leader ? { prot_leader: true, prot_gov: true, staff: false } : { prot_leader: false })
    .eq("id", memberId)
    .eq("alliance_id", allianceId);
  return upErr ? { error: upErr.message } : { ok: true };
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

/** Write the exact opposite of some ledger rows. */
export async function reverseRows(rows: LedgerRow[], noteText: string, actor: string) {
  if (!rows.length) return;
  const { error } = await db()
    .from("econ_ledger")
    .insert(
      rows.map((r) => ({
        member_id: r.member_id,
        resource: r.resource,
        amount: -r.amount,
        kind: "adjustment",
        note: noteText,
        created_by: actor,
      }))
    );
  if (error) console.error("prot reversal failed:", error.message, rows);
}

/**
 * Take amounts out of a prot's pool, largest holders first.
 * Undoes itself if a concurrent spend pushed any holder below zero.
 */
export async function debitProtPool(opts: {
  allianceId: number;
  amounts: Record<string, number>;
  excludeMemberId?: string;
  note: string;
  actorDiscordId: string;
}): Promise<{ rows: LedgerRow[] } | { error: string }> {
  const supa = db();
  const { data: members } = await supa
    .from("econ_members")
    .select("id")
    .eq("alliance_id", opts.allianceId)
    .eq("status", "active");
  const ids = (members ?? [])
    .map((m) => String(m.id))
    .filter((id) => id !== opts.excludeMemberId);
  if (!ids.length) return { error: "No other active members hold funds" };

  const { data: bals, error: bErr } = await supa
    .from("econ_balances")
    .select("member_id, resource, balance")
    .in("member_id", ids);
  if (bErr) return { error: "Could not read balances" };

  const rows: LedgerRow[] = [];
  for (const [res, need] of Object.entries(opts.amounts)) {
    if (!(Number(need) > 0)) continue;
    const holders = (bals ?? [])
      .filter((b) => String(b.resource) === res && Number(b.balance) > 0)
      .map((b) => ({ id: String(b.member_id), balance: Number(b.balance) }))
      .sort((a, b) => b.balance - a.balance);
    const avail = holders.reduce((s, h) => s + h.balance, 0);
    if (avail + 1e-9 < Number(need)) {
      return { error: `Not enough ${res} in the prot deposit (have ${avail}, need ${need})` };
    }
    let left = Number(need);
    for (const h of holders) {
      if (left <= 0) break;
      const take = Math.min(h.balance, left);
      rows.push({
        member_id: h.id,
        resource: res,
        amount: -take,
        kind: "adjustment",
        note: opts.note,
        created_by: opts.actorDiscordId,
      });
      left = Math.round((left - take) * 100) / 100;
    }
  }
  if (!rows.length) return { error: "Nothing to take" };

  const { error } = await supa.from("econ_ledger").insert(rows);
  if (error) return { error: error.message };

  const { data: after, error: aErr } = await supa
    .from("econ_balances")
    .select("member_id, resource, balance")
    .in("member_id", [...new Set(rows.map((r) => r.member_id))]);
  const overdrawn = (after ?? []).some(
    (b) =>
      Number(b.balance) < -0.001 &&
      rows.some((r) => r.member_id === String(b.member_id) && r.resource === String(b.resource))
  );
  if (aErr || overdrawn) {
    await reverseRows(rows, `Reversal: ${opts.note}`, opts.actorDiscordId);
    return { error: "Balances changed while processing. Try again." };
  }
  return { rows };
}

/**
 * Pay a prot grant from the other members' deposits.
 * The request is claimed first so it can only be paid once.
 */
export async function payProtRequestFromDeposit(opts: {
  requestId: string;
  allianceId: number;
  actorDiscordId: string;
}): Promise<{ ok: true } | { error: string }> {
  const supa = db();
  const { data: req, error: rErr } = await supa
    .from("econ_requests")
    .select("id, status, amounts, member_id, econ_members!inner(alliance_id, status)")
    .eq("id", opts.requestId)
    .maybeSingle();
  if (rErr) return { error: rErr.message };
  if (!req) return { error: "Request not found" };

  const mem = (Array.isArray(req.econ_members) ? req.econ_members[0] : req.econ_members) as
    | { alliance_id?: number; status?: string }
    | undefined;
  if (!mem || Number(mem.alliance_id) !== opts.allianceId) {
    return { error: "Request is not from this protectorate" };
  }
  if (mem.status !== "active") return { error: "That member is not active" };
  const before = String(req.status);
  if (!["pending", "approved"].includes(before)) return { error: "Request is not open for payment" };

  const amounts = (req.amounts ?? {}) as Record<string, number>;
  const need = Object.entries(amounts).filter(([, v]) => Number(v) > 0);
  if (!need.length) return { error: "Request has no amounts" };

  const now = new Date().toISOString();
  const { data: claimed, error: cErr } = await supa
    .from("econ_requests")
    .update({ status: "paid", decided_at: now, paid_at: now, decision_note: "Paid from prot deposit" })
    .eq("id", opts.requestId)
    .eq("status", before)
    .select("id");
  if (cErr) return { error: cErr.message };
  if (!claimed?.length) return { error: "Already handled" };

  const release = () =>
    supa.from("econ_requests").update({ status: before, paid_at: null, decision_note: null }).eq("id", opts.requestId);

  const recipientId = String(req.member_id);
  const tag = opts.requestId.slice(0, 8);
  const debit = await debitProtPool({
    allianceId: opts.allianceId,
    amounts,
    excludeMemberId: recipientId,
    note: `Prot grant pay #${tag}`,
    actorDiscordId: opts.actorDiscordId,
  });
  if ("error" in debit) {
    await release();
    return debit;
  }

  const { error: credErr } = await supa.from("econ_ledger").insert(
    need.map(([resource, amount]) => ({
      member_id: recipientId,
      resource,
      amount: Number(amount),
      kind: "grant",
      note: `Prot grant paid #${tag}`,
      created_by: opts.actorDiscordId,
    }))
  );
  if (credErr) {
    await reverseRows(debit.rows, `Reversal: prot grant #${tag}`, opts.actorDiscordId);
    await release();
    return { error: `Ledger failed: ${credErr.message}` };
  }

  await supa.from("econ_audit_log").insert({
    actor_discord_id: opts.actorDiscordId,
    action: "prot_request_paid",
    details: { requestId: opts.requestId, allianceId: opts.allianceId, amounts },
  });

  return { ok: true };
}
