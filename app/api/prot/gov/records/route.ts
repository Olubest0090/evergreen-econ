import { protViewer } from "@/lib/protPreview";
import { NextResponse } from "next/server";
import { requireProtGov } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { getProtBacking } from "@/lib/protBacking";

export const dynamic = "force-dynamic";

/** Read-only records for the caller's own alliance. */
export async function GET() {
  const gov = await protViewer();
  if (!gov || gov.allianceId == null) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const supa = db();
  const { data: members, error } = await supa
    .from("econ_members")
    .select("id, discord_id")
    .eq("alliance_id", gov.allianceId);
  if (error) return NextResponse.json({ error: "Could not load" }, { status: 500 });
  const ids = (members ?? []).map((m) => String(m.id));
  const actors = (members ?? []).map((m) => String(m.discord_id));
  if (!ids.length) return NextResponse.json({ error: "No members" }, { status: 404 });

  try {
    const [backing, wds, log] = await Promise.all([
      getProtBacking(gov.allianceId, !gov.preview),
      supa
        .from("econ_withdrawals")
        .select("id, amounts, status, requested_at, econ_members(leader_name, nation_id)")
        .in("member_id", ids)
        .order("requested_at", { ascending: false })
        .limit(80),
      supa
        .from("econ_audit_log")
        .select("id, action, created_at")
        .in("actor_discord_id", actors)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    return NextResponse.json({ backing, withdrawals: wds.data ?? [], log: log.data ?? [] });
  } catch (e) {
    console.error("prot records:", e);
    return NextResponse.json({ error: "Could not load" }, { status: 500 });
  }
}
