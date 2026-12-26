import { redirect } from "next/navigation";
import { requireProtGov } from "@/lib/auth";
import TopMenu from "@/app/components/TopMenu";
import ProtGovClient from "./ProtGovClient";
import RecordingButton from "./RecordingButton";
import PanelPoster from "./PanelPoster";

export default async function ProtGovPage() {
  const gov = await requireProtGov();
  if (!gov) redirect("/");
  return (
    <>
      <div className="mx-auto flex max-w-lg items-center justify-end px-3 pt-4">
        <TopMenu staff={false} restricted={gov.restricted} protGov />
      </div>
      {gov.protLeader && (
        <div className="mx-auto max-w-lg px-3 pt-2">
          <a href="/prot/gov/key" className="btn w-full">
            API key
          </a>
        </div>
      )}
      <RecordingButton />
      <PanelPoster />
      <ProtGovClient />
    </>
  );
}
