import { protViewer } from "@/lib/protPreview";
import { redirect } from "next/navigation";
import TopMenu from "@/app/components/TopMenu";
import RecordsClient from "./RecordsClient";

export default async function ProtRecordsPage() {
  const gov = await protViewer();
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
