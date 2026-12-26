import { NextResponse } from "next/server";
import { requireProtGov, requireProtLeader } from "@/lib/auth";
import { protSend, testConnection, type Kind } from "@/lib/protBank";
import { previewDisburse } from "@/lib/disburse";
import { getProtApiKey } from "@/lib/protSecrets";
import { getProtBacking } from "@/lib/protBacking";
import { rejectIfLocked } from "@/lib/lockdownGate";
import { cleanAmounts } from "@/lib/resources";
import type { BankAmounts } from "@/lib/pnwBank";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return fail("Invalid request");
  const action = String(body.action || "");
  const leaderOnly = ["send", "preview", "disburse"].includes(action);
  const me = leaderOnly ? await requireProtLeader() : await requireProtGov();
  if (!me || me.allianceId == null) return fail(leaderOnly ? "Only the leader can do this" : "Not allowed", 403);
  const allianceId = me.allianceId;

  try {
    if (action === "test") {
      const nation = await testConnection(allianceId);
      return NextResponse.json({ ok: true, message: `Key works for ${nation.nation_name}. No money moved.` });
    }
    if (action === "available") {
      return NextResponse.json({ available: (await getProtBacking(allianceId)).available });
    }

    const taxId = Number(body.taxId);
    const days = Math.min(60, Math.max(1, Math.floor(Number(body.days) || 7)));
    const plan = async () => {
      if (!Number.isInteger(taxId) || taxId <= 0) throw new Error("Enter the in-game tax bracket ID");
      const apiKey = await getProtApiKey(allianceId);
      if (!apiKey) throw new Error("Save the API key first");
      const p = await previewDisburse({ taxId, days, allianceId, apiKey });
      return p.rows.filter((r) => !r.skipped && Object.keys(r.need).length);
    };
    if (action === "preview") {
      return NextResponse.json({
        rows: (await plan()).map((r) => ({ nationId: r.nationId, leader: r.leaderName, need: r.need })),
      });
    }

    const locked = await rejectIfLocked("withdrawal");
    if (locked) return fail(locked);
    if (body.confirm !== true) return fail("Confirm first");
    const requestId = String(body.requestId || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) {
      return fail("Invalid request");
    }
    const base = { allianceId, requestId, actor: me.discordId };

    if (action === "disburse") {
      const rows = await plan();
      const started = Date.now();
      let sent = 0;
      const problems: string[] = [];
      let done = 0;
      for (const r of rows) {
        if (Date.now() - started > 40_000) break;
        const result = await protSend({ ...base, kind: "disburse", receiver: r.nationId, amounts: r.need as BankAmounts });
        done += 1;
        if (result.status === "sent") sent += 1;
        else problems.push(`${r.leaderName}: ${result.error}`);
        if (result.status === "unknown") break;
      }
      return NextResponse.json({
        ok: true,
        message: [`Sent ${sent} of ${rows.length}.`, done < rows.length ? "Stopped early. Preview again before sending more." : "", ...problems]
          .filter(Boolean)
          .join(" "),
      });
    }

    if (action !== "send" && action !== "offshore") return fail("Unknown action");
    const amounts = cleanAmounts(body.amounts, true);
    const positive = Object.fromEntries(Object.entries(amounts ?? {}).filter(([, v]) => Number(v) > 0));
    if (!Object.keys(positive).length) return fail("Enter an amount");
    const receiver = action === "send" ? Number(body.receiver) : 0;
    if (action === "send" && !(Number.isSafeInteger(receiver) && receiver > 0)) return fail("Enter a nation ID");

    const result = await protSend({ ...base, kind: action as Kind, receiver, amounts: positive as BankAmounts });
    if (result.status !== "sent") return fail(result.error || "Send failed");
    return NextResponse.json({ ok: true, message: `Sent${result.ref ? ` (bank record #${result.ref})` : ""}` });
  } catch (e) {
    console.error("prot bank:", e instanceof Error ? e.message : "failed");
    return fail(e instanceof Error ? e.message : "Failed", 500);
  }
}
