import { protViewer } from "@/lib/protPreview";
import { NextResponse } from "next/server";
import { requireProtLeader } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { protKeyStatus, removeProtApiKey, saveProtApiKey } from "@/lib/protSecrets";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function audit(actor: string, action: string, allianceId: number) {
  await db().from("econ_audit_log").insert({
    actor_discord_id: actor,
    action,
    details: { allianceId },
  });
}

export async function GET() {
  const me = await protViewer();
  if (!me?.protLeader || me.allianceId == null) return fail("Not allowed", 403);
  try {
    return NextResponse.json(await protKeyStatus(me.allianceId));
  } catch {
    return fail("Could not read key status", 500);
  }
}

export async function POST(req: Request) {
  const me = await requireProtLeader();
  if (!me || me.allianceId == null) return fail("Not allowed", 403);
  const body = await req.json().catch(() => null);
  const apiKey = String(body?.apiKey ?? "").trim();
  if (!/^[A-Za-z0-9]{8,80}$/.test(apiKey)) return fail("That doesn't look like an API key");
  try {
    const result = await saveProtApiKey({
      allianceId: me.allianceId,
      nationId: me.nationId,
      discordId: me.discordId,
      apiKey,
    });
    if ("error" in result) return fail(result.error);
  } catch (e) {
    console.error("prot key save:", e instanceof Error ? e.message : "failed");
    return fail("Could not save the key", 500);
  }
  await audit(me.discordId, "prot_key_saved", me.allianceId);
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const me = await requireProtLeader();
  if (!me || me.allianceId == null) return fail("Not allowed", 403);
  try {
    await removeProtApiKey(me.allianceId);
  } catch {
    return fail("Could not remove the key", 500);
  }
  await audit(me.discordId, "prot_key_removed", me.allianceId);
  return NextResponse.json({ ok: true });
}
