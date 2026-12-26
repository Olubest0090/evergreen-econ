import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { isResource, parseAmount } from "@/lib/resources";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Evergreen staff only: add to or remove from a prot member's deposit. */
export async function POST(req: Request) {
  const staff = await requireStaff();
  if (!staff?.canManageRoles) return fail("Not allowed", 403);

  const body = await req.json().catch(() => null);
  const allianceId = Number(body?.allianceId);
  const memberId = String(body?.memberId ?? "");
  const resource = String(body?.resource ?? "");
  const raw = String(body?.amount ?? "").trim();
  const negative = raw.startsWith("-");
  const parsed = parseAmount(raw.replace(/^[+-]/, ""));
  const note = String(body?.note ?? "").trim().slice(0, 300);
  if (!UUID.test(memberId) || !isResource(resource) || parsed === null || parsed <= 0) {
    return fail("Enter an amount like 5m or -250k");
  }
  const amount = negative ? -parsed : parsed;
  const supa = db();

  const { data: prot } = await supa.from("econ_prots").select("alliance_id").eq("alliance_id", allianceId).maybeSingle();
  const { data: mem } = await supa.from("econ_members").select("id, alliance_id").eq("id", memberId).maybeSingle();
  if (!prot || !mem || Number(mem.alliance_id) !== allianceId) return fail("Member is not in that protectorate", 403);

  if (negative) {
    const { data: bal, error } = await supa
      .from("econ_balances")
      .select("balance")
      .eq("member_id", memberId)
      .eq("resource", resource)
      .maybeSingle();
    if (error) return fail("Could not check the balance", 500);
    if (Number(bal?.balance ?? 0) + amount < 0) return fail("That would take the balance below zero");
  }

  const { error } = await supa.from("econ_ledger").insert({
    member_id: memberId,
    resource,
    amount,
    kind: "adjustment",
    note: note || "Evergreen gov adjustment",
    created_by: staff.discordId,
  });
  if (error) return fail("Could not save", 500);

  await supa.from("econ_audit_log").insert({
    actor_discord_id: staff.discordId,
    action: "prot_balance_adjust_staff",
    target_member: memberId,
    details: { resource, amount, allianceId, note },
  });
  return NextResponse.json({ ok: true });
}
