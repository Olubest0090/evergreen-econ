import { NextResponse } from "next/server";
import { requireProtGov } from "@/lib/auth";
import { db } from "@/lib/supabase";
import {
  getProtDepositTotals,
  getProtName,
  payProtRequestFromDeposit,
} from "@/lib/prot";
import { cleanAmounts, isResource, parseAmount } from "@/lib/resources";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const note = (v: unknown) => String(v ?? "").trim().slice(0, 300);

/** Kinds that go to Evergreen staff (not handled by prot gov alone). */
const TO_EVERGREEN = new Set(["prot_loan", "prot_grant", "prot_offshore"]);

export async function GET(req: Request) {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);

  const allianceId = gov.allianceId;
  const a = new URL(req.url).searchParams.get("a") || "requests";
  const status = new URL(req.url).searchParams.get("status") || "pending";
  const supa = db();

  if (a === "overview") {
    const [totals, name, pending] = await Promise.all([
      getProtDepositTotals(allianceId),
      getProtName(allianceId),
      supa
        .from("econ_requests")
        .select("id, member_id, econ_members!inner(alliance_id)", { count: "exact", head: true })
        .eq("econ_members.alliance_id", allianceId)
        .eq("status", "pending")
        .not("kind", "in", "(prot_loan,prot_grant,prot_offshore)"),
    ]);
    return NextResponse.json({
      allianceId,
      name: name ?? `Alliance #${allianceId}`,
      depositTotals: totals,
      pendingCount: pending.count ?? 0,
    });
  }

  if (a === "requests") {
    const states =
      status === "history"
        ? ["paid", "denied", "cancelled"]
        : status === "approved"
          ? ["approved"]
          : status === "to_evergreen"
            ? ["pending", "approved"]
            : ["pending"];

    const { data: members } = await supa
      .from("econ_members")
      .select("id")
      .eq("alliance_id", allianceId);
    const ids = (members ?? []).map((m) => m.id);
    if (!ids.length) return NextResponse.json({ requests: [] });

    let q = supa
      .from("econ_requests")
      .select(
        "id, kind, status, amounts, purpose, decision_note, created_at, decided_at, paid_at, member_id, econ_members(discord_username, nation_id, leader_name, alliance_id)"
      )
      .in("member_id", ids)
      .in("status", states)
      .order("created_at", { ascending: states[0] === "pending" })
      .limit(80);

    if (status === "to_evergreen") {
      q = q.in("kind", ["prot_loan", "prot_grant", "prot_offshore"]);
    } else if (status !== "history") {
      // Member-facing requests only (not Evergreen inbox items)
      q = q.not("kind", "in", "(prot_loan,prot_grant,prot_offshore)");
    }

    const { data, error } = await q;
    if (error) return fail("Could not load requests", 500);
    return NextResponse.json({ requests: data ?? [] });
  }

  if (a === "members") {
    const { data, error } = await supa
      .from("econ_members")
      .select(
        "id, discord_username, nation_id, nation_name, leader_name, status, prot_gov, last_login"
      )
      .eq("alliance_id", allianceId)
      .order("leader_name");
    if (error) return fail("Could not load members", 500);

    const ids = (data ?? []).map((m) => m.id);
    const { data: bals } = ids.length
      ? await supa.from("econ_balances").select("member_id, resource, balance").in("member_id", ids)
      : { data: [] as { member_id: string; resource: string; balance: number }[] };

    return NextResponse.json({ members: data ?? [], balances: bals ?? [] });
  }

  return fail("Unknown", 400);
}

export async function POST(req: Request) {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);
  const allianceId = gov.allianceId;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const action = String(body.action || "");
  const supa = db();

  // ——— Decide on member grant/warchest ———
  if (action === "decide") {
    const id = String(body.requestId || "");
    const decision = String(body.decision || "");
    if (!UUID.test(id) || !["approve", "deny"].includes(decision)) return fail("Invalid request");

    const { data: reqRow } = await supa
      .from("econ_requests")
      .select("id, status, kind, member_id, econ_members!inner(alliance_id)")
      .eq("id", id)
      .maybeSingle();
    if (!reqRow) return fail("Request not found", 404);
    const m = Array.isArray(reqRow.econ_members) ? reqRow.econ_members[0] : reqRow.econ_members;
    if (Number((m as { alliance_id?: number })?.alliance_id) !== allianceId) {
      return fail("Not your protectorate's request", 403);
    }
    if (TO_EVERGREEN.has(String(reqRow.kind))) {
      return fail("That request is handled by Evergreen staff", 403);
    }
    if (reqRow.status !== "pending") return fail("Already handled");

    const { error } = await supa
      .from("econ_requests")
      .update({
        status: decision === "approve" ? "approved" : "denied",
        decided_at: new Date().toISOString(),
        decision_note: note(body.note) || null,
      })
      .eq("id", id)
      .eq("status", "pending");
    if (error) return fail(error.message, 500);

    await supa.from("econ_audit_log").insert({
      actor_discord_id: gov.discordId,
      action: decision === "approve" ? "prot_request_approved" : "prot_request_denied",
      details: { requestId: id, allianceId },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "pay") {
    const id = String(body.requestId || "");
    if (!UUID.test(id)) return fail("Invalid request");
    // Guard: only non-Evergreen kinds
    const { data: reqRow } = await supa
      .from("econ_requests")
      .select("kind")
      .eq("id", id)
      .maybeSingle();
    if (reqRow && TO_EVERGREEN.has(String(reqRow.kind))) {
      return fail("That request is handled by Evergreen staff", 403);
    }
    const result = await payProtRequestFromDeposit({
      requestId: id,
      allianceId,
      actorDiscordId: gov.discordId,
    });
    if ("error" in result) return fail(result.error, 400);
    return NextResponse.json({ ok: true });
  }

  // ——— Request loan / grant / offshore transfer FROM Evergreen ———
  if (action === "request_evergreen") {
    const kindRaw = String(body.kind || "");
    const kind =
      kindRaw === "prot_loan" || kindRaw === "loan"
        ? "prot_loan"
        : kindRaw === "prot_grant" || kindRaw === "grant"
          ? "prot_grant"
          : kindRaw === "prot_offshore" || kindRaw === "offshore"
            ? "prot_offshore"
            : null;
    if (!kind) return fail("Choose loan, grant, or offshore");
    const amounts = cleanAmounts(body.amounts);
    const purpose = String(body.purpose || "").trim().slice(0, 400);
    if (!amounts) return fail("Enter at least one amount");
    if (!purpose) return fail("Say what it is for");

    const { count } = await supa
      .from("econ_requests")
      .select("id", { count: "exact", head: true })
      .eq("member_id", gov.id)
      .in("kind", ["prot_loan", "prot_grant", "prot_offshore"])
      .in("status", ["pending", "approved"]);
    if ((count ?? 0) >= 5) {
      return fail("You already have 5 open requests to Evergreen", 429);
    }

    // Offshore: reserve by debiting the prot pool first (hold), then Evergreen fulfills in-game
    if (kind === "prot_offshore") {
      const totals = await getProtDepositTotals(allianceId);
      for (const [r, need] of Object.entries(amounts)) {
        if ((totals[r] ?? 0) + 1e-9 < need) {
          return fail(`Not enough ${r} in prot deposit to offshore (have ${totals[r] ?? 0})`);
        }
      }
      // Debit pool (same distribution as grant pay), no credit to a member — funds reserved
      const hold = await reserveFromProtPool({
        allianceId,
        amounts,
        actorDiscordId: gov.discordId,
        noteText: "Held for offshore to Evergreen",
      });
      if ("error" in hold) return fail(hold.error);
    }

    const { data: ins, error } = await supa
      .from("econ_requests")
      .insert({
        member_id: gov.id,
        kind,
        amounts,
        purpose: `[Prot #${allianceId}] ${purpose}`,
      })
      .select("id")
      .maybeSingle();
    if (error) {
      console.error("prot evergreen request:", error.message);
      return fail("Could not save request", 500);
    }

    await supa.from("econ_audit_log").insert({
      actor_discord_id: gov.discordId,
      action: "prot_request_to_evergreen",
      details: { requestId: ins?.id, kind, allianceId, amounts },
    });
    return NextResponse.json({ ok: true, id: ins?.id });
  }

  // ——— Adjust a member deposit (prot gov, same AA only) ———
  if (action === "adjust") {
    const memberId = String(body.memberId || "");
    const resource = String(body.resource || "");
    const raw = String(body.amount ?? "").trim();
    const negative = raw.startsWith("-");
    const parsed = parseAmount(raw.replace(/^[+-]/, ""));
    if (!UUID.test(memberId) || !isResource(resource) || parsed === null || parsed <= 0) {
      return fail("Enter an amount like 5m or -250k");
    }
    const amount = negative ? -parsed : parsed;

    const { data: mem } = await supa
      .from("econ_members")
      .select("id, alliance_id, status")
      .eq("id", memberId)
      .maybeSingle();
    if (!mem || Number(mem.alliance_id) !== allianceId) {
      return fail("Member is not in your protectorate", 403);
    }

    if (negative) {
      const { data: bal } = await supa
        .from("econ_balances")
        .select("balance")
        .eq("member_id", memberId)
        .eq("resource", resource)
        .maybeSingle();
      if (Number(bal?.balance ?? 0) + amount < 0) {
        return fail("That would take the balance below zero");
      }
    }

    const { error } = await supa.from("econ_ledger").insert({
      member_id: memberId,
      resource,
      amount,
      kind: "adjustment",
      note: note(body.note) || "Prot gov adjustment",
      created_by: gov.discordId,
    });
    if (error) return fail("Could not save", 500);

    await supa.from("econ_audit_log").insert({
      actor_discord_id: gov.discordId,
      action: "prot_balance_adjust",
      target_member: memberId,
      details: { resource, amount, allianceId, note: note(body.note) },
    });
    return NextResponse.json({ ok: true });
  }

  return fail("Unknown action");
}

/** Debit prot pool holders for an offshore hold (no recipient credit). */
async function reserveFromProtPool(opts: {
  allianceId: number;
  amounts: Record<string, number>;
  actorDiscordId: string;
  noteText: string;
}): Promise<{ ok: true } | { error: string }> {
  const supa = db();
  const { data: members } = await supa
    .from("econ_members")
    .select("id")
    .eq("alliance_id", opts.allianceId)
    .eq("status", "active");
  const memberIds = (members ?? []).map((m) => String(m.id));
  if (!memberIds.length) return { error: "No active members" };

  const { data: bals } = await supa
    .from("econ_balances")
    .select("member_id, resource, balance")
    .in("member_id", memberIds);

  const byRes = new Map<string, { member_id: string; balance: number }[]>();
  for (const b of bals ?? []) {
    const r = String(b.resource);
    const bal = Number(b.balance) || 0;
    if (bal <= 0) continue;
    const list = byRes.get(r) ?? [];
    list.push({ member_id: String(b.member_id), balance: bal });
    byRes.set(r, list);
  }
  for (const list of byRes.values()) list.sort((a, b) => b.balance - a.balance);

  for (const [res, need] of Object.entries(opts.amounts)) {
    if (!(need > 0)) continue;
    const avail = (byRes.get(res) ?? []).reduce((s, x) => s + x.balance, 0);
    if (avail + 1e-9 < need) {
      return { error: `Not enough ${res} (have ${avail}, need ${need})` };
    }
  }

  const rows: {
    member_id: string;
    resource: string;
    amount: number;
    kind: string;
    note: string;
    created_by: string;
  }[] = [];

  for (const [res, need] of Object.entries(opts.amounts)) {
    if (!(need > 0)) continue;
    let left = need;
    for (const h of byRes.get(res) ?? []) {
      if (left <= 0) break;
      const take = Math.min(h.balance, left);
      if (take <= 0) continue;
      rows.push({
        member_id: h.member_id,
        resource: res,
        amount: -take,
        kind: "adjustment",
        note: opts.noteText,
        created_by: opts.actorDiscordId,
      });
      left = Math.round((left - take) * 100) / 100;
    }
  }

  if (rows.length) {
    const { error } = await supa.from("econ_ledger").insert(rows);
    if (error) return { error: error.message };
  }
  return { ok: true };
}
