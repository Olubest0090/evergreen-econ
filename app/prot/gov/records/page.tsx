import { redirect } from "next/navigation";
import { requireProtGov } from "@/lib/auth";
import TopMenu from "@/app/components/TopMenu";
import RecordsClient from "./RecordsClient";

export default async function ProtRecordsPage() {
  const gov = await requireProtGov();
  if (!gov) redirect("/");
  return (
    <>
      <div className="mx-auto flex max-w-lg items-center justify-end px-3 pt-4">
        <TopMenu staff={false} restricted={gov.restricted} protGov />
      </div>
      <RecordsClient />
    </>
  );
}
