import { protViewer } from "@/lib/protPreview";
import { NextResponse } from "next/server";
import { requireProtGov } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { cleanAmounts } from "@/lib/resources";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const TYPES = ["city", "infra", "land", "project", "other"];

export async function GET() {
  const gov = await protViewer();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);
  const supa = db();
  const [grants, members] = await Promise.all([
    supa
      .from("econ_prot_grants")
      .select("id, nation_id, leader_name, grant_type, amounts, status, note, issued_at")
      .eq("alliance_id", gov.allianceId)
      .order("issued_at", { ascending: false })
      .limit(200),
    supa
      .from("econ_members")
      .select("id, nation_id, leader_name")
      .eq("alliance_id", gov.allianceId)
      .eq("status", "active")
      .order("leader_name"),
  ]);
  if (grants.error || members.error) return fail("Could not load", 500);
  return NextResponse.json({ grants: grants.data, members: members.data });
}

export async function POST(req: Request) {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);
  const allianceId = gov.allianceId;
  const body = await req.json().catch(() => null);
  if (!body) return fail("Invalid request");
  const supa = db();
  const audit = (action: string, details: Record<string, unknown>) =>
    supa.from("econ_audit_log").insert({
      actor_discord_id: gov.discordId,
      action,
      details: { allianceId, ...details },
    });

  if (body.action === "issue") {
    const type = String(body.grantType || "other");
    const cleaned = cleanAmounts(body.amounts, true);
    const amounts = Object.fromEntries(Object.entries(cleaned ?? {}).filter(([, v]) => Number(v) > 0));
    if (!TYPES.includes(type) || !Object.keys(amounts).length) return fail("Enter a type and an amount");
    const { data: mem } = await supa
      .from("econ_members")
      .select("id, nation_id, leader_name")
      .eq("id", String(body.memberId || ""))
      .eq("alliance_id", allianceId)
      .maybeSingle();
    if (!mem) return fail("Pick one of your members");
    const { error } = await supa.from("econ_prot_grants").insert({
      alliance_id: allianceId,
      member_id: mem.id,
      nation_id: Number(mem.nation_id),
      leader_name: mem.leader_name,
      grant_type: type,
      amounts,
      note: String(body.note || "").trim().slice(0, 300) || null,
      issued_by: gov.discordId,
    });
    if (error) return fail("Could not save", 500);
    await audit("prot_grant_recorded", { nationId: Number(mem.nation_id), type, amounts });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "collected" || body.action === "waived") {
    const { data, error } = await supa
      .from("econ_prot_grants")
      .update({ status: body.action, closed_by: gov.discordId, closed_at: new Date().toISOString() })
      .eq("id", String(body.id || ""))
      .eq("alliance_id", allianceId)
      .eq("status", "active")
      .select("id")
      .maybeSingle();
    if (error || !data) return fail("That grant was already handled or not found");
    await audit(`prot_grant_${body.action}`, { grantId: data.id });
    return NextResponse.json({ ok: true });
  }

  return fail("Unknown action");
}
