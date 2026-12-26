import { NextResponse } from "next/server";
import { requireProtGov } from "@/lib/auth";
import { postProtPanel } from "@/lib/protPanel";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = await req.json().catch(() => null);
  try {
    await postProtPanel(gov.allianceId, String(body?.channelId || "").trim(), gov.discordId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
