import { redirect } from "next/navigation";
import { getAnyMe as getMe } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { refreshProt } from "@/lib/protOffshore";
import { fetchCities, fetchLatestMarketPrices } from "@/lib/pnw";
import { RESOURCES, LABEL, fmt } from "@/lib/resources";
import TopMenu from "@/app/components/TopMenu";
import GladixMark from "@/app/components/GladixMark";
import GrantRepayCard from "@/app/components/GrantRepayCard";
import { getMemberGrantRepayView } from "@/lib/grantRepay";
import { fetchNationFlags } from "@/lib/nationFlags";
import { ResourceAmountList } from "@/app/components/ResourceAmount";
import Greeting from "@/app/components/Greeting";

type Rule = { base: Record<string, number>; per_city: Record<string, number>; active: boolean };

export default async function HomePage() {
  const me = await getMe();
  if (!me) redirect("/login");
  if (me.allianceId != null) await refreshProt();
  const supa = db();

  const [
    { data: bal },
    { data: rule },
    { data: override },
    { data: taxes },
    cities,
    market,
  ] = await Promise.all([
    supa.from("econ_balances").select("resource, balance").eq("member_id", me.id),
    me.allianceId != null
      ? supa.from("econ_prot_warchest").select("base, per_city, active").eq("alliance_id", me.allianceId).maybeSingle()
      : supa.from("econ_warchest_rules").select("base, per_city, active").eq("name", "Default").maybeSingle(),
    supa.from("econ_warchest_overrides").select("targets, note").eq("nation_id", me.nationId).maybeSingle(),
    supa.from("econ_tax_rates").select("name, money_pct, resource_pct, note").order("sort").order("name"),
    fetchCities(me.nationId),
    fetchLatestMarketPrices().catch(() => null),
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
  if (me.allianceId == null && override?.targets) {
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

  // Market prices to show (skip money — always $1)
  const priceRows =
    market?.prices
      ? RESOURCES.filter((k) => k !== "money")
          .map((k) => ({
            key: k,
            label: LABEL[k],
            price: Number(market.prices[k] ?? 0),
          }))
          .filter((row) => Number.isFinite(row.price) && row.price > 0)
      : [];

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 px-4 pb-10 pt-5">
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
        <div className="min-w-0 flex-1">
          <Greeting />
          <h1 className="truncate text-2xl font-bold">{me.leaderName ?? me.username}</h1>
          <p className="text-xs text-[var(--muted)]">
            {me.nationName} · Nation #{me.nationId}
            {me.staff && <span className="chip chip-gold ml-2">econ staff</span>}
            {me.restricted && <span className="chip ml-2">sapling</span>}
          </p>
        </div>
        <TopMenu staff={me.staff} restricted={me.restricted} protGov={me.protGov} />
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

      {/* In-game average market prices (P&W daily averages) */}
      <section className="card">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--muted)]">Market prices</h2>
          {market?.date && (
            <span className="text-[10.5px] text-[var(--muted)]">
              P&amp;W avg · {market.date}
            </span>
          )}
        </div>
        {priceRows.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            Market prices unavailable right now.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {priceRows.map((row) => (
              <div key={row.key} className="rounded-xl bg-black/25 p-2.5">
                <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--muted)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`https://politicsandwar.com/img/resources/${row.key}.png`}
                    alt={row.label}
                    width={14}
                    height={14}
                    className="h-3.5 w-3.5 object-contain"
                  />
                  {row.label}
                </div>
                <p className="font-bold">${fmt(row.price)}</p>
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-[10.5px] text-[var(--muted)]">
          Politics &amp; War published daily average trade prices.
        </p>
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

      {me.allianceId == null && taxes && taxes.length > 0 && (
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
        <GladixMark variant="credits" />
      </section>

      <div className="pb-2">
        <GladixMark variant="footer" />
      </div>
    </main>
  );
}
