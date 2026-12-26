import { NextResponse } from "next/server";
import { requireProtGov } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { postProtPanel } from "@/lib/protPanel";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Prot gov posts their own alliance's control panel in their own Discord server. */
export async function POST(req: Request) {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);
  const body = await req.json().catch(() => null);
  const channelId = String(body?.channelId ?? "").trim();
  try {
    await postProtPanel(gov.allianceId, channelId, gov.discordId);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Could not post the panel");
  }
  await db().from("econ_audit_log").insert({
    actor_discord_id: gov.discordId,
    action: "prot_panel_posted",
    details: { allianceId: gov.allianceId, channelId },
  });
  return NextResponse.json({ ok: true });
}
