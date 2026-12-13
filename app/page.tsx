import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { fetchCities } from "@/lib/pnw";
import { RESOURCES, LABEL, fmt } from "@/lib/resources";
import Nav from "@/app/components/Nav";
import GladixMark from "@/app/components/GladixMark";
import GrantRepayCard from "@/app/components/GrantRepayCard";
import { getMemberGrantRepayView } from "@/lib/grantRepay";
import { fetchNationFlags } from "@/lib/nationFlags";
import { ResourceAmount, ResourceAmountList } from "@/app/components/ResourceAmount";

type Rule = { base: Record<string, number>; per_city: Record<string, number>; active: boolean };

export default async function HomePage() {
  const me = await getMe();
  if (!me) redirect("/login");
  const supa = db();

  const [{ data: bal }, { data: ledger }, { data: rule }, { data: override }, { data: taxes }, cities] = await Promise.all([
    supa.from("econ_balances").select("resource, balance").eq("member_id", me.id),
    supa.from("econ_ledger").select("id, resource, amount, kind, note, created_at").eq("member_id", me.id).order("created_at", { ascending: false }).limit(15),
    supa.from("econ_warchest_rules").select("base, per_city, active").eq("name", "Default").maybeSingle(),
    supa.from("econ_warchest_overrides").select("targets, note").eq("nation_id", me.nationId).maybeSingle(),
    supa.from("econ_tax_rates").select("name, money_pct, resource_pct, note").order("sort").order("name"),
    fetchCities(me.nationId),
  ]);

  const balances = new Map<string, number>(
    (bal ?? []).map((b): [string, number] => [String(b.resource), Number(b.balance)])
  );
  const grantRepay = await getMemberGrantRepayView(me.id, me.nationId);

  let flagUrl: string | null = null;
  try {
    const flags = await fetchNationFlags([me.nationId]);
    flagUrl = flags.get(me.nationId) || null;
  } catch {
    flagUrl = null;
  }

  const owned = RESOURCES.filter((r) => (balances.get(r) ?? 0) !== 0);

  let target: Record<string, number> | null = null;
  let targetNote = "";
  const r = rule as Rule | null;
  if (override?.targets) {
    target = override.targets as Record<string, number>;
    targetNote = override.note || "Set for your nation by econ staff";
  } else if (r?.active) {
    const t: Record<string, number> = {};
    for (const k of RESOURCES) {
      const v = Number(r.base?.[k] ?? 0) + Number(r.per_city?.[k] ?? 0) * (cities ?? 0);
      if (v > 0) t[k] = Math.round(v * 100) / 100;
    }
    target = t;
    targetNote = cities ? `Based on your ${cities} cities` : "City count unavailable right now";
  }

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 px-4 pb-24 pt-5">
      <header className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={flagUrl || "https://politicsandwar.com/img/default.jpg"}
          alt=""
          width={56}
          height={56}
          className="h-14 w-14 shrink-0 rounded-xl object-cover bg-black/30 ring-1 ring-white/10"
          referrerPolicy="no-referrer"
        />
        <div className="min-w-0">
          <p className="text-sm text-[var(--muted)]">Welcome back</p>
          <h1 className="truncate text-2xl font-bold">{me.leaderName ?? me.username}</h1>
          <p className="text-xs text-[var(--muted)]">
            {me.nationName} · Nation #{me.nationId}
            {me.staff && <span className="chip chip-gold ml-2">econ staff</span>}
            {me.restricted && <span className="chip ml-2">sapling</span>}
          </p>
        </div>
      </header>

      <section className="card">
        <h2 className="mb-2 text-sm font-semibold text-[var(--muted)]">Your bank balance</h2>
        {owned.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            Nothing here yet. Deposit to the alliance bank and you will be credited automatically.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {owned.map((k) => (
              <div key={k} className="rounded-xl bg-black/25 p-2.5">
                <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--muted)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`https://politicsandwar.com/img/resources/${k}.png`}
                    alt={LABEL[k]}
                    width={14}
                    height={14}
                    className="h-3.5 w-3.5 object-contain"
                  />
                  {LABEL[k]}
                </div>
                <p className="font-bold">
                  {k === "money" ? "$" : ""}
                  {fmt(balances.get(k) ?? 0)}
                </p>
              </div>
            ))}
          </div>
        )}
        <a href="/bank" className="btn mt-3 w-full">
          Withdraw
        </a>
      </section>

      {!me.restricted && (
        <GrantRepayCard
          onRepayTax={grantRepay.onRepayTax}
          taxId={grantRepay.settings?.tax_id ?? null}
          taxIds={grantRepay.settings?.tax_ids ?? null}
          totalPct={grantRepay.totalPct}
          grants={grantRepay.grants.map((g) => ({
            grantId: g.grantId,
            grantType: g.grantType,
            pct: g.pct,
            remaining: g.remaining,
            original: g.original,
            remainingValue: g.remainingValue,
            originalValue: g.originalValue,
            note: g.note,
          }))}
        />
      )}

      {/* Warchest: hidden entirely for saplings / restricted */}
      {!me.restricted && (
        <section className="card">
          <h2 className="mb-1 text-sm font-semibold text-[var(--muted)]">Your warchest target</h2>
          {target && Object.keys(target).length > 0 ? (
            <>
              <div className="font-semibold">
                <ResourceAmountList amounts={target} />
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">{targetNote}</p>
              <a href="/requests" className="btn-ghost mt-3">
                Request warchest support
              </a>
            </>
          ) : (
            <p className="text-sm text-[var(--muted)]">Econ staff haven&apos;t published the warchest list yet.</p>
          )}
        </section>
      )}

      {taxes && taxes.length > 0 && (
        <section className="card">
          <h2 className="mb-2 text-sm font-semibold text-[var(--muted)]">Alliance tax rates</h2>
          <ul className="space-y-1 text-sm">
            {taxes.map((t) => (
              <li key={t.name} className="flex justify-between gap-2">
                <span>{t.name}</span>
                <span className="text-[var(--muted)]">
                  {Number(t.money_pct)}% money · {Number(t.resource_pct)}% resources
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2 className="mb-2 text-sm font-semibold text-[var(--muted)]">Recent activity</h2>
        {(ledger ?? []).length === 0 && (
          <p className="text-sm text-[var(--muted)]">No transactions yet.</p>
        )}
        <ul className="divide-y divide-[var(--border)]">
          {ledger?.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate capitalize">{String(l.kind).replace("_", " ")}</p>
                <p className="text-[10.5px] text-[var(--muted)]">
                  {new Date(l.created_at).toLocaleString()}
                </p>
              </div>
              <span
                className={
                  Number(l.amount) >= 0 ? "text-[var(--accent)]" : "text-[var(--danger)]"
                }
              >
                <ResourceAmount
                  resource={String(l.resource)}
                  amount={l.amount}
                  showSign
                />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <GladixMark variant="credits" />
      </section>

      <div className="pb-2">
        <GladixMark variant="footer" />
      </div>

      <Nav staff={me.staff} restricted={me.restricted} />
    </main>
  );
}
