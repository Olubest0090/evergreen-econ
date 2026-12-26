import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { offshoreSince } from "@/lib/protOffshore";
import { getProtBacking } from "@/lib/protBacking";
import { listProts, reverseRows, type LedgerRow } from "@/lib/prot";

export const dynamic = "force-dynamic";

const KINDS = ["prot_loan", "prot_grant", "prot_offshore"];
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function gate() {
  const s = await requireStaff();
  return s?.can("requests") ? s : null;
}

export async function GET() {
  if (!(await gate())) return fail("Not allowed", 403);
  const supa = db();
  const [reqs, debts] = await Promise.all([
    supa
      .from("econ_requests")
      .select(
        "id, kind, status, amounts, purpose, decision_note, created_at, econ_members(leader_name, nation_id, alliance_id)"
      )
      .in("kind", KINDS)
      .order("created_at", { ascending: false })
      .limit(100),
    supa
      .from("econ_prot_debts")
      .select("id, alliance_id, kind, amounts, status, created_at, closed_at")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  if (reqs.error || debts.error) return fail("Could not load requests", 500);
  return NextResponse.json({ requests: reqs.data ?? [], debts: debts.data ?? [], prots: await listProts() });
}

export async function POST(req: Request) {
  const staff = await gate();
  if (!staff) return fail("Not allowed", 403);
  const body = await req.json().catch(() => null);
  const id = String(body?.id ?? "");
  const op = String(body?.op ?? "");
  const supa = db();
  const audit = (action: string, details: Record<string, unknown>) =>
    supa.from("econ_audit_log").insert({ actor_discord_id: staff.discordId, action, details });

  // Settle a debt: collect takes the funds out of their deposit, waive leaves them as a gift
  if (op === "collect" || op === "waive") {
    if (!id) return fail("Invalid request");
    const status = op === "collect" ? "collected" : "waived";
    const { data: done, error } = await supa
      .from("econ_prot_debts")
      .update({ status, closed_by: staff.discordId, closed_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "open")
      .select("id, alliance_id, amounts");
    if (error) return fail("Could not save", 500);
    if (!done?.length) return fail("That was already settled");

    if (op === "collect") {
      // Checked after closing, so a withdrawal at the same moment can't use the same funds
      let problem: string | null = null;
      try {
        const { available } = await getProtBacking(Number(done[0].alliance_id));
        const short = Object.keys(done[0].amounts as Record<string, number>).filter(
          (k) => (available[k] ?? 0) < -0.001
        );
        if (short.length) problem = `Their deposit doesn't have enough ${short.join(", ")}`;
      } catch {
        problem = "Could not check their deposit. Try again.";
      }
      if (problem) {
        await supa
          .from("econ_prot_debts")
          .update({ status: "open", closed_by: null, closed_at: null })
          .eq("id", id);
        return fail(problem);
      }
    }
    await audit(`prot_debt_${status}`, { debtId: id, allianceId: done[0].alliance_id, amounts: done[0].amounts });
    return NextResponse.json({ ok: true });
  }

  const from: Record<string, string[]> = {
    approve: ["pending"],
    deny: ["pending", "approved"],
    paid: ["approved"],
  };
  if (!id || !from[op]) return fail("Invalid request");

  if (op === "paid") {
    const { data: row } = await supa
      .from("econ_requests")
      .select("kind, created_at")
      .eq("id", id)
      .maybeSingle();
    if (row?.kind === "prot_offshore" && Date.parse(row.created_at) >= Date.parse(await offshoreSince())) {
      return fail("This transfer is detected automatically. Deny the request to clear it.");
    }
  }
  const now = new Date().toISOString();
  const patch =
    op === "approve"
      ? { status: "approved", decided_at: now }
      : op === "deny"
        ? { status: "denied", decided_at: now }
        : { status: "paid", paid_at: now };

  const { data: done, error } = await supa
    .from("econ_requests")
    .update(patch)
    .eq("id", id)
    .in("kind", KINDS)
    .in("status", from[op])
    .select("id, kind, amounts, purpose");
  if (error) return fail("Could not save", 500);
  if (!done?.length) return fail("That was already handled");

  // A paid loan or grant goes into their deposit and opens a debt
  if (op === "paid" && done[0].kind !== "prot_offshore") {
    const allianceId = Number(/^\[Prot #(\d+)\]/.exec(String(done[0].purpose ?? ""))?.[1] ?? 0);
    const amounts = Object.fromEntries(
      Object.entries((done[0].amounts ?? {}) as Record<string, number>).filter(([, v]) => Number(v) > 0)
    );
    const { error: debtErr } =
      allianceId && Object.keys(amounts).length
        ? await supa.from("econ_prot_debts").insert({
            request_id: id,
            alliance_id: allianceId,
            kind: done[0].kind === "prot_loan" ? "loan" : "grant",
            amounts,
            created_by: staff.discordId,
          })
        : { error: { message: "request has no alliance or amounts" } };
    if (debtErr) {
      console.error("prot debt:", debtErr.message);
      await supa.from("econ_requests").update({ status: "approved", paid_at: null }).eq("id", id);
      return fail("Could not add it to their deposit. Try again.", 500);
    }
  }

  // Older offshore requests held member balances; give those back on deny
  if (op === "deny" && done[0].kind === "prot_offshore") {
    const { data: held } = await supa
      .from("econ_ledger")
      .select("member_id, resource, amount, kind, note, created_by")
      .eq("note", `Offshore hold #${id}`);
    if (held?.length) {
      await reverseRows(held as LedgerRow[], `Refund: offshore hold #${id}`, staff.discordId);
    }
  }

  await audit(`prot_inbox_${op}`, { requestId: id });
  return NextResponse.json({ ok: true });
}
