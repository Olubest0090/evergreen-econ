import { protViewer } from "@/lib/protPreview";
import { NextResponse } from "next/server";
import { requireProtGov } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { getProtDepositTotals } from "@/lib/prot";
import { getProtBacking } from "@/lib/protBacking";
import { fetchAllianceHoldings } from "@/lib/pnw";
import { cleanAmounts } from "@/lib/resources";
import { marketWorth } from "@/lib/marketWorth";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
type Amounts = Record<string, number>;

async function readRule(allianceId: number) {
  const { data, error } = await db()
    .from("econ_prot_warchest")
    .select("base, per_city, active")
    .eq("alliance_id", allianceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { base: Amounts; per_city: Amounts; active: boolean } | null) ?? null;
}

export async function GET(req: Request) {
  const gov = await protViewer();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);
  const allianceId = gov.allianceId;
  const view = new URL(req.url).searchParams.get("a") || "overview";
  const supa = db();

  try {
    if (view === "warchest") {
      const rule = await readRule(allianceId);
      return NextResponse.json({ rule: rule ?? { base: {}, per_city: {} } });
    }

    const { data: members, error } = await supa
      .from("econ_members")
      .select("id, nation_id, leader_name")
      .eq("alliance_id", allianceId)
      .eq("status", "active");
    if (error) throw new Error(error.message);
    const ids = (members ?? []).map((m) => String(m.id));

    if (view === "overview") {
      const [held, backing, pending] = await Promise.all([
        getProtDepositTotals(allianceId),
        getProtBacking(allianceId, !gov.preview),
        ids.length
          ? supa
              .from("econ_requests")
              .select("id", { count: "exact", head: true })
              .in("member_id", ids)
              .eq("status", "pending")
              .not("kind", "in", "(prot_loan,prot_grant,prot_offshore)")
          : Promise.resolve({ count: 0 }),
      ]);
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const none = Promise.resolve({ data: [] as unknown[], error: null });
      const [dep, paid, sent, worth] = await Promise.all([
        ids.length
          ? supa.from("econ_ledger").select("resource, amount").in("member_id", ids).eq("kind", "deposit").gte("created_at", since).limit(20000)
          : none,
        ids.length
          ? supa.from("econ_requests").select("amounts").in("member_id", ids).eq("status", "paid").not("kind", "in", "(prot_loan,prot_grant,prot_offshore)").gte("paid_at", since).limit(5000)
          : none,
        ids.length
          ? supa.from("econ_withdrawals").select("amounts").in("member_id", ids).eq("status", "sent").gte("sent_at", since).limit(5000)
          : none,
        marketWorth(held).catch(() => null),
      ]);
      const sum = (rows: unknown) => {
        const t: Record<string, number> = {};
        for (const row of (rows ?? []) as { resource?: string; amount?: number; amounts?: Record<string, number> }[]) {
          const entries = row.resource ? [[row.resource, row.amount]] : Object.entries(row.amounts ?? {});
          for (const [k, v] of entries) t[String(k)] = Math.round(((t[String(k)] ?? 0) + Number(v)) * 100) / 100;
        }
        return t;
      };
      return NextResponse.json({
        worth: worth?.label ?? null,
        deposits: sum(dep.data),
        grants: sum(paid.data),
        withdrawn: sum(sent.data),
        members: ids.length,
        pending: pending.count ?? 0,
        held,
        offshored: backing.offshored,
        available: backing.available,
      });
    }

    if (view === "audit") {
      const [rule, nations, bals] = await Promise.all([
        readRule(allianceId),
        fetchAllianceHoldings(allianceId),
        ids.length
          ? supa.from("econ_balances").select("member_id, resource, balance").in("member_id", ids)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (bals.error) throw new Error(bals.error.message);
      const roster = nations.filter((n) => (n.alliance_position || "").toUpperCase() !== "APPLICANT");
      const cities = new Map(roster.map((n) => [Number(n.id), Number(n.num_cities ?? 0)]));
      const deposits: Record<string, number> = {};
      for (const b of bals.data ?? []) deposits[`${b.member_id}:${b.resource}`] = Number(b.balance) || 0;

      const rows = (members ?? []).map((m) => {
        const c = cities.get(Number(m.nation_id)) ?? 0;
        const missing: Record<string, number> = {};
        if (rule?.active) {
          for (const k of Object.keys({ ...rule.base, ...rule.per_city })) {
            const target = Number(rule.base[k] ?? 0) + Number(rule.per_city[k] ?? 0) * c;
            const short = Math.round((target - (deposits[`${m.id}:${k}`] ?? 0)) * 100) / 100;
            if (short > 0) missing[k] = short;
          }
        }
        return { nationId: Number(m.nation_id), leader: m.leader_name, cities: c, missing };
      });
      const onSite = new Set((members ?? []).map((m) => Number(m.nation_id)));
      return NextResponse.json({
        targetActive: !!rule?.active,
        total: rows.length,
        under: rows.filter((r) => Object.keys(r.missing).length > 0),
        notRegistered: roster
          .filter((n) => !onSite.has(Number(n.id)))
          .map((n) => `${n.leader_name} (#${n.id})`),
      });
    }
  } catch (e) {
    console.error("prot panel:", e);
    return fail("Could not load", 500);
  }
  return fail("Unknown");
}

export async function POST(req: Request) {
  const gov = await requireProtGov();
  if (!gov || gov.allianceId == null) return fail("Not allowed", 403);
  const body = await req.json().catch(() => null);
  if (!body) return fail("Invalid request");

  const clean = (v: unknown) =>
    v && typeof v === "object" && Object.keys(v).length ? cleanAmounts(v, true) : {};
  const base = clean(body.base);
  const perCity = clean(body.per_city);
  if (!base || !perCity) return fail("Check the amounts");

  const supa = db();
  const { error } = await supa.from("econ_prot_warchest").upsert({
    alliance_id: gov.allianceId,
    base,
    per_city: perCity,
    active: true,
    updated_by: gov.discordId,
    updated_at: new Date().toISOString(),
  });
  if (error) return fail("Could not save", 500);
  await supa.from("econ_audit_log").insert({
    actor_discord_id: gov.discordId,
    action: "prot_warchest_updated",
    details: { allianceId: gov.allianceId, base, per_city: perCity },
  });
  return NextResponse.json({ ok: true });
}
