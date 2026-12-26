import { redirect } from "next/navigation";
import { requireProtGov } from "@/lib/auth";
import TopMenu from "@/app/components/TopMenu";
import BankClient from "./BankClient";
import PanelBox from "./PanelBox";

export default async function ProtBankPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const gov = await requireProtGov();
  if (!gov) redirect("/");
  const { view } = await searchParams;
  const current = view === "send" || view === "disburse" ? view : "offshore";
  return (
    <>
      <div className="mx-auto flex max-w-lg items-center justify-end px-3 pt-4">
        <TopMenu staff={false} restricted={gov.restricted} protGov />
      </div>
      {current !== "offshore" && !gov.protLeader ? (
        <p className="mx-auto max-w-lg px-3 pt-4 text-sm">Only the leader can use this.</p>
      ) : (
        <BankClient key={current} view={current} />
      )}
      {current === "offshore" && <PanelBox />}
    </>
  );
}
