import { NextResponse } from "next/server";
import { requireProtGov } from "@/lib/auth";
import { db } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function startedAt(allianceId: number): Promise<string | null> {
  const { data, error } = await db()
    .from("econ_settings")
    .select("value")
    .eq("key", `prot_deposits_since_${allianceId}`)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const at = (data?.value as { at?: string } | undefined)?.at;
  return at && !at.startsWith("9999") ? at : null;
}

export async function GET() {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);
  try {
    return NextResponse.json({ since: await startedAt(gov.allianceId) });
  } catch {
    return fail("Could not load", 500);
  }
}

/** Start counting this prot's bank deposits from this moment. Earlier ones are never backfilled. */
export async function POST() {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);
  try {
    if (await startedAt(gov.allianceId)) return fail("Already recording");
    const at = new Date().toISOString();
    const { error } = await db()
      .from("econ_settings")
      .upsert({ key: `prot_deposits_since_${gov.allianceId}`, value: { at } }, { onConflict: "key" });
    if (error) return fail("Could not save", 500);
    await db().from("econ_audit_log").insert({
      actor_discord_id: gov.discordId,
      action: "prot_recording_started",
      details: { allianceId: gov.allianceId, at },
    });
    return NextResponse.json({ since: at });
  } catch {
    return fail("Could not save", 500);
  }
}
