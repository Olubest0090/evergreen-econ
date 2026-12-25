import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { getProtDetail, listProts, setMemberProtGov, setMemberProtLeader } from "@/lib/prot";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Only those who can manage roles may see or change the prot list. */
async function gate() {
  const s = await requireStaff();
  return s?.canManageRoles ? s : null;
}

export async function GET(req: NextRequest) {
  if (!(await gate())) return fail("Not allowed", 403);
  const id = Number(req.nextUrl.searchParams.get("id"));
  try {
    if (Number.isSafeInteger(id) && id > 0) {
      const detail = await getProtDetail(id);
      if (!detail) return fail("Protectorate not found", 404);
      return NextResponse.json(detail);
    }
    return NextResponse.json({ prots: await listProts() });
  } catch (e) {
    console.error("prots GET:", e);
    return fail("Could not load prots", 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await gate();
  if (!staff) return fail("Not allowed", 403);
  const body = await req.json().catch(() => null);
  const action = String(body?.action ?? "register");

  // Assign / revoke prot gov on a member of that AA
  if (action === "set_prot_gov") {
    const memberId = String(body?.memberId ?? "");
    const allianceId = Number(body?.allianceId);
    const protGov = body?.protGov === true;
    if (!memberId || !Number.isSafeInteger(allianceId) || allianceId <= 0) {
      return fail("memberId and allianceId required", 400);
    }
    const result = await setMemberProtGov(memberId, allianceId, protGov);
    if ("error" in result) return fail(result.error, 400);
    await db().from("econ_audit_log").insert({
      actor_discord_id: staff.discordId,
      action: protGov ? "prot_gov_granted" : "prot_gov_revoked",
      details: { memberId, allianceId },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "set_prot_leader") {
    const memberId = String(body?.memberId ?? "");
    const allianceId = Number(body?.allianceId);
    const leader = body?.leader === true;
    if (!memberId || !Number.isSafeInteger(allianceId) || allianceId <= 0) {
      return fail("memberId and allianceId required", 400);
    }
    const result = await setMemberProtLeader(memberId, allianceId, leader);
    if ("error" in result) return fail(result.error, 400);
    await db().from("econ_audit_log").insert({
      actor_discord_id: staff.discordId,
      action: leader ? "prot_leader_granted" : "prot_leader_revoked",
      details: { memberId, allianceId },
    });
    return NextResponse.json({ ok: true });
  }

  // Register a new protectorate
  const allianceId = Number(body?.allianceId);
  const name = String(body?.name ?? "").trim().slice(0, 80);
  if (!Number.isSafeInteger(allianceId) || allianceId <= 0 || !name) {
    return fail("Enter an alliance ID and name", 400);
  }
  const { error } = await db()
    .from("econ_prots")
    .upsert({ alliance_id: allianceId, name, added_by: staff.discordId });
  if (error) return fail("Could not save", 500);
  await db().from("econ_audit_log").insert({
    actor_discord_id: staff.discordId,
    action: "prot_registered",
    details: { allianceId, name },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await gate())) return fail("Not allowed", 403);
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) return fail("Bad ID", 400);
  const { error } = await db().from("econ_prots").delete().eq("alliance_id", id);
  return error ? fail("Could not remove", 500) : NextResponse.json({ ok: true });
}
