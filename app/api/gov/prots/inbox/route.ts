import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { offshoreSince } from "@/lib/protOffshore";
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
  const { data, error } = await db()
    .from("econ_requests")
    .select(
      "id, kind, status, amounts, purpose, decision_note, created_at, econ_members(leader_name, nation_id, alliance_id)"
    )
    .in("kind", KINDS)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return fail("Could not load requests", 500);
  return NextResponse.json({ requests: data ?? [], prots: await listProts() });
}

export async function POST(req: Request) {
  const staff = await gate();
  if (!staff) return fail("Not allowed", 403);
  const body = await req.json().catch(() => null);
  const id = String(body?.id ?? "");
  const op = String(body?.op ?? "");
  const from: Record<string, string[]> = {
    approve: ["pending"],
    deny: ["pending", "approved"],
    paid: ["approved"],
  };
  if (!id || !from[op]) return fail("Invalid request");

  const supa = db();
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
    .select("id, kind");
  if (error) return fail("Could not save", 500);
  if (!done?.length) return fail("That was already handled");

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

  await supa.from("econ_audit_log").insert({
    actor_discord_id: staff.discordId,
    action: `prot_inbox_${op}`,
    details: { requestId: id },
  });
  return NextResponse.json({ ok: true });
}
