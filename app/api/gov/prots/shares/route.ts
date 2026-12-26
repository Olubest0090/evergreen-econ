import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { getOffshoreBankTotal } from "@/lib/econDiscordPanel";
import { getProtBacking } from "@/lib/protBacking";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await requireStaff())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { data: prots, error } = await db().from("econ_prots").select("alliance_id, name").order("name");
    if (error) throw new Error(error.message);
    const rows: { name: string; amounts: Record<string, number> }[] = [];
    for (const p of prots ?? []) {
      rows.push({ name: String(p.name), amounts: (await getProtBacking(Number(p.alliance_id))).available });
    }
    const total = (await getOffshoreBankTotal()).amounts as Record<string, number>;
    const evg: Record<string, number> = { ...total };
    for (const row of rows) {
      for (const [k, v] of Object.entries(row.amounts)) evg[k] = Math.round(((evg[k] ?? 0) - v) * 100) / 100;
    }
    return NextResponse.json({ total, evg, prots: rows });
  } catch (e) {
    console.error("offshore shares:", e);
    return NextResponse.json({ error: "Could not load offshore totals" }, { status: 500 });
  }
}
