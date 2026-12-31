import { protViewer } from "@/lib/protPreview";
import { NextResponse } from "next/server";
import { requireProtGov } from "@/lib/auth";
import { db } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Read-only: what the caller's own prot owes or has settled with Evergreen. */
export async function GET() {
  const gov = await protViewer();
  if (!gov || gov.allianceId == null) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { data, error } = await db()
    .from("econ_prot_debts")
    .select("id, kind, amounts, status, created_at, closed_at")
    .eq("alliance_id", gov.allianceId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return NextResponse.json({ error: "Could not load" }, { status: 500 });
  return NextResponse.json({ debts: data ?? [] });
}
