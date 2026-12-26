import { redirect } from "next/navigation";
import { getAnyMe as getMe } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { refreshProt } from "@/lib/protOffshore";
import { getProtName } from "@/lib/prot";
import TopMenu from "@/app/components/TopMenu";
import GladixMark from "@/app/components/GladixMark";
import BankClient from "./BankClient";

export default async function BankPage() {
  const me = await getMe();
  if (!me) redirect("/login");
  if (me.allianceId != null) await refreshProt();
  const { data } = await db().from("econ_balances").select("resource, balance").eq("member_id", me.id);
  const balances: Record<string, number> = {};
  for (const b of data ?? []) balances[b.resource] = Number(b.balance);
  const bankId = me.allianceId ?? 15590;
  const bankName = me.allianceId != null ? (await getProtName(me.allianceId)) ?? "Your alliance" : "Evergreen";
  return (
    <>
      <div className="mx-auto flex max-w-lg items-center justify-end px-4 pt-4">
        <TopMenu staff={me.staff} restricted={me.restricted} protGov={me.protGov} />
      </div>
      <BankClient balances={balances} staff={me.staff} bankId={bankId} bankName={bankName} />
      <div className="px-4 pb-8 pt-2">
        <GladixMark variant="footer" />
      </div>
    </>
  );
}
