import { redirect } from "next/navigation";
import { getAnyMe as getMe } from "@/lib/auth";
import { db } from "@/lib/supabase";
import TopMenu from "@/app/components/TopMenu";
import GladixMark from "@/app/components/GladixMark";
import { ResourceAmount } from "@/app/components/ResourceAmount";

export default async function HistoryPage() {
  const me = await getMe();
  if (!me) redirect("/login");

  const { data: ledger } = await db()
    .from("econ_ledger")
    .select("id, resource, amount, kind, note, created_at")
    .eq("member_id", me.id)
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 px-4 pb-10 pt-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-[var(--muted)]">Account</p>
          <h1 className="text-2xl font-bold">Transaction history</h1>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Your recent bank activity
          </p>
        </div>
        <TopMenu staff={me.staff} restricted={me.restricted} protGov={me.protGov} />
      </header>

      <section className="card">
        {(ledger ?? []).length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No transactions yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {ledger?.map((l) => (
              <li
                key={l.id}
                className="flex items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate capitalize">
                    {String(l.kind).replace(/_/g, " ")}
                  </p>
                  <p className="text-[10.5px] text-[var(--muted)]">
                    {new Date(l.created_at).toLocaleString()}
                  </p>
                  {l.note && (
                    <p className="mt-0.5 truncate text-[10.5px] text-[var(--muted)]">
                      {l.note}
                    </p>
                  )}
                </div>
                <span
                  className={
                    Number(l.amount) >= 0
                      ? "text-[var(--accent)]"
                      : "text-[var(--danger)]"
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
        )}
      </section>

      <div className="pb-2">
        <GladixMark variant="footer" />
      </div>
    </main>
  );
}
