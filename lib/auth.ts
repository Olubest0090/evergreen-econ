import { readSession } from "@/lib/session";
import { db } from "@/lib/supabase";
import { getSessionEpoch } from "@/lib/securityCore";
import { isProtAlliance } from "@/lib/prot";

export const PERMS = ["requests", "withdrawals", "balances", "import", "rules", "members", "roles"] as const;
export type Perm = (typeof PERMS)[number];

/**
 * Logged-in member. allianceId === null means Evergreen.
 * staff is Evergreen-only and is always false when allianceId is set.
 * protGov is only meaningful for protectorate members.
 */
export type Me = {
  id: string; // econ_members.id
  discordId: string;
  username: string;
  nationId: number;
  nationName: string | null;
  leaderName: string | null;
  staff: boolean;
  /** Saplings (restricted member roles): site access but no grant/warchest requests. */
  restricted: boolean;
  /** null = Evergreen; set = registered protectorate alliance id */
  allianceId: number | null;
  /** Prot-only gov flag; never implies Evergreen staff. */
  protGov: boolean;
  /** The one prot leader; may set the alliance API key. */
  protLeader: boolean;
};

export type Staff = Me & {
  /** null means every permission. */
  perms: string[] | null;
  isHead: boolean;
  /** Heads can manage roles. Until a head exists, every staff member can. */
  canManageRoles: boolean;
  can: (p: Perm) => boolean;
};

type MemberRow = {
  id: string;
  discord_id: string | number;
  discord_username: string;
  nation_id: number | string;
  nation_name: string | null;
  leader_name: string | null;
  status: string;
  restricted?: boolean | null;
  alliance_id?: number | string | null;
  prot_gov?: boolean | null;
  prot_leader?: boolean | null;
};

function rowToMe(data: MemberRow, sessionStaff: boolean): Me {
  const raw = data.alliance_id;
  const allianceId =
    raw == null || raw === "" ? null : Number(raw);
  const isProt = allianceId != null && Number.isFinite(allianceId) && allianceId > 0;
  return {
    id: data.id,
    discordId: String(data.discord_id),
    username: data.discord_username,
    nationId: Number(data.nation_id),
    nationName: data.nation_name,
    leaderName: data.leader_name,
    // Never treat prot members as Evergreen staff
    staff: isProt ? false : sessionStaff,
    restricted: !!data.restricted,
    allianceId: isProt ? allianceId : null,
    protGov: isProt ? !!data.prot_gov || !!data.prot_leader : false,
    protLeader: isProt ? !!data.prot_leader : false,
  };
}

async function loadMemberByDiscord(discordId: string): Promise<MemberRow | null> {
  const { data } = await db()
    .from("econ_members")
    .select(
      "id, discord_id, discord_username, nation_id, nation_name, leader_name, status, restricted, alliance_id, prot_gov, prot_leader"
    )
    .eq("discord_id", discordId)
    .maybeSingle();
  return (data as MemberRow | null) ?? null;
}

/**
 * Any active member (Evergreen or protectorate).
 * Use this for member-facing pages: home, bank, requests, withdrawals, history.
 */
export async function getAnyMe(): Promise<Me | null> {
  const s = await readSession();
  if (!s) return null;
  const liveEpoch = await getSessionEpoch(s.discordId);
  if (s.epoch < liveEpoch) return null;
  const data = await loadMemberByDiscord(s.discordId);
  if (!data || data.status !== "active") return null;
  const me = rowToMe(data, s.staff);
  // Removing a prot cuts off its members at once
  if (me.allianceId != null && !(await isProtAlliance(me.allianceId))) return null;
  return me;
}

/**
 * Evergreen members only. Prot members (alliance_id set) are refused here.
 * Prefer getAnyMe() for shared member UI; keep getMe() for Evergreen-only surfaces
 * and for requireStaff.
 */
export async function getMe(): Promise<Me | null> {
  const me = await getAnyMe();
  if (!me || me.allianceId != null) return null;
  return me;
}

/** Protectorate member only (alliance_id set). */
export async function getProtMe(): Promise<Me | null> {
  const me = await getAnyMe();
  if (!me || me.allianceId == null) return null;
  return me;
}

/** Evergreen staff only. Prot users never pass this check. */
export async function requireStaff(): Promise<Staff | null> {
  const me = await getMe();
  if (!me || !me.staff) return null;
  const supa = db();
  const [{ data: row }, { count: heads }] = await Promise.all([
    supa.from("econ_staff").select("role, perms").eq("discord_id", me.discordId).maybeSingle(),
    supa.from("econ_staff").select("discord_id", { count: "exact", head: true }).eq("role", "head"),
  ]);
  const isHead = row?.role === "head";
  const perms: string[] | null = !row || isHead ? null : ((row.perms as string[]) ?? []);
  return {
    ...me,
    perms,
    isHead,
    canManageRoles: isHead || (heads ?? 0) === 0,
    can: (p: Perm) => perms === null || perms.includes(p),
  };
}

/**
 * Protectorate gov for the caller's own alliance.
 * Never grants Evergreen staff powers or access to Evergreen settings/keys/offshore.
 */
export async function requireProtGov(): Promise<Me | null> {
  const me = await getProtMe();
  if (!me || !me.protGov) return null;
  return me;
}

/** The leader of the caller's own protectorate. */
export async function requireProtLeader(): Promise<Me | null> {
  const me = await getProtMe();
  return me && me.protLeader ? me : null;
}

/** True when this member belongs to Evergreen (not a prot). */
export function isEvergreen(me: Me): boolean {
  return me.allianceId == null;
}

/** True when this member belongs to a registered protectorate. */
export function isProt(me: Me): boolean {
  return me.allianceId != null;
}
