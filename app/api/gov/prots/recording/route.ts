import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { listProtAllianceIds } from "@/lib/prot";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const keyFor = (id: number) => `prot_deposits_since_${id}`;

async function startedAt(allianceId: number): Promise<string | null> {
  const { data, error } = await db()
    .from("econ_settings")
    .select("value")
    .eq("key", keyFor(allianceId))
    .maybeSingle();
  if (error) throw new Error(error.message);
  const at = (data?.value as { at?: string } | undefined)?.at;
  return at && !at.startsWith("9999") ? at : null;
}

export async function GET(req: Request) {
  if (!(await requireStaff())) return fail("Forbidden", 403);
  const allianceId = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isSafeInteger(allianceId) || allianceId <= 0) return fail("Invalid prot");
  try {
    return NextResponse.json({ since: await startedAt(allianceId) });
  } catch {
    return fail("Could not load", 500);
  }
}

/** Count this prot's bank deposits from now. Earlier ones are never added. */
export async function POST(req: Request) {
  const staff = await requireStaff();
  if (!staff) return fail("Forbidden", 403);
  const body = await req.json().catch(() => null);
  const allianceId = Number(body?.allianceId);
  try {
    if (!(await listProtAllianceIds()).includes(allianceId)) return fail("Not a registered prot");
    if (await startedAt(allianceId)) return fail("Already recording");
    const at = new Date().toISOString();
    const { error } = await db()
      .from("econ_settings")
      .upsert({ key: keyFor(allianceId), value: { at } }, { onConflict: "key" });
    if (error) return fail("Could not save", 500);
    await db().from("econ_audit_log").insert({
      actor_discord_id: staff.discordId,
      action: "prot_recording_started",
      details: { allianceId, at },
    });
    return NextResponse.json({ since: at });
  } catch {
    return fail("Could not save", 500);
  }
}
