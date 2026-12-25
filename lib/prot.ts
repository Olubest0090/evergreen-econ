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
