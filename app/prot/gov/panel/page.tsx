import { redirect } from "next/navigation";
import { requireProtGov } from "@/lib/auth";
import TopMenu from "@/app/components/TopMenu";
import PanelClient from "./PanelClient";

export default async function ProtPanelPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const gov = await requireProtGov();
  if (!gov) redirect("/");
  const { view } = await searchParams;
  const current = view === "warchest" || view === "audit" ? view : "overview";
  return (
    <>
      <div className="mx-auto flex max-w-lg items-center justify-end px-3 pt-4">
        <TopMenu staff={false} restricted={gov.restricted} protGov />
      </div>
      <PanelClient key={current} view={current} />
    </>
  );
}
