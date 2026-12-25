import { NextResponse } from "next/server";
import { requireProtGov } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { getProtDepositTotals, getProtName, payProtRequestFromDeposit } from "@/lib/prot";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);

  const allianceId = gov.allianceId;
  const a = new URL(req.url).searchParams.get("a") || "requests";
  const status = new URL(req.url).searchParams.get("status") || "pending";
  const supa = db();

  if (a === "overview") {
    const [totals, name, pending] = await Promise.all([
      getProtDepositTotals(allianceId),
      getProtName(allianceId),
      supa
        .from("econ_requests")
        .select("id, econ_members!inner(alliance_id)", { count: "exact", head: true })
        .eq("econ_members.alliance_id", allianceId)
        .eq("status", "pending"),
    ]);
    return NextResponse.json({
      allianceId,
      name: name ?? `Alliance #${allianceId}`,
      depositTotals: totals,
      pendingCount: pending.count ?? 0,
    });
  }

  if (a === "requests") {
    const states =
      status === "history"
        ? ["paid", "denied", "cancelled"]
        : status === "approved"
          ? ["approved"]
          : ["pending"];

    // Members of this prot only
    const { data: members } = await supa
      .from("econ_members")
      .select("id")
      .eq("alliance_id", allianceId);
    const ids = (members ?? []).map((m) => m.id);
    if (!ids.length) return NextResponse.json({ requests: [] });

    const { data, error } = await supa
      .from("econ_requests")
      .select(
        "id, kind, status, amounts, purpose, decision_note, created_at, decided_at, paid_at, member_id, econ_members(discord_username, nation_id, leader_name, alliance_id)"
      )
      .in("member_id", ids)
      .in("status", states)
      .order("created_at", { ascending: states[0] === "pending" })
      .limit(80);
    if (error) return fail("Could not load requests", 500);
    return NextResponse.json({ requests: data ?? [] });
  }

  if (a === "members") {
    const { data, error } = await supa
      .from("econ_members")
      .select(
        "id, discord_username, nation_id, nation_name, leader_name, status, prot_gov, last_login"
      )
      .eq("alliance_id", allianceId)
      .order("leader_name");
    if (error) return fail("Could not load members", 500);
    return NextResponse.json({ members: data ?? [] });
  }

  return fail("Unknown", 400);
}

export async function POST(req: Request) {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);
  const allianceId = gov.allianceId;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const action = String(body.action || "");
  const supa = db();

  if (action === "decide") {
    const id = String(body.requestId || "");
    const decision = String(body.decision || "");
    if (!UUID.test(id) || !["approve", "deny"].includes(decision)) return fail("Invalid request");

    const { data: reqRow } = await supa
      .from("econ_requests")
      .select("id, status, member_id, econ_members!inner(alliance_id)")
      .eq("id", id)
      .maybeSingle();
    if (!reqRow) return fail("Request not found", 404);
    const m = Array.isArray(reqRow.econ_members) ? reqRow.econ_members[0] : reqRow.econ_members;
    if (Number((m as { alliance_id?: number })?.alliance_id) !== allianceId) {
      return fail("Not your protectorate's request", 403);
    }
    if (reqRow.status !== "pending") return fail("Already handled");

    const { error } = await supa
      .from("econ_requests")
      .update({
        status: decision === "approve" ? "approved" : "denied",
        decided_at: new Date().toISOString(),
        decision_note: String(body.note ?? "").trim().slice(0, 300) || null,
      })
      .eq("id", id)
      .eq("status", "pending");
    if (error) return fail(error.message, 500);

    await supa.from("econ_audit_log").insert({
      actor_discord_id: gov.discordId,
      action: decision === "approve" ? "prot_request_approved" : "prot_request_denied",
      details: { requestId: id, allianceId },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "pay") {
    const id = String(body.requestId || "");
    if (!UUID.test(id)) return fail("Invalid request");
    const result = await payProtRequestFromDeposit({
      requestId: id,
      allianceId,
      actorDiscordId: gov.discordId,
    });
    if ("error" in result) return fail(result.error, 400);
    return NextResponse.json({ ok: true });
  }

  return fail("Unknown action");
}
