import { redirect } from "next/navigation";
import { getAnyMe as getMe } from "@/lib/auth";
import TopMenu from "@/app/components/TopMenu";
import GladixMark from "@/app/components/GladixMark";
import RequestsClient from "./RequestsClient";

export default async function RequestsPage() {
  const me = await getMe();
  if (!me) redirect("/login");
  // Saplings / restricted cannot use grant or warchest requests
  if (me.restricted) redirect("/");
  return (
    <>
      <div className="mx-auto flex max-w-lg items-center justify-end px-4 pt-4">
        <TopMenu staff={me.staff} restricted={me.restricted} protGov={me.protGov} />
      </div>
      <RequestsClient />
      <div className="px-4 pb-8 pt-2">
        <GladixMark variant="footer" />
      </div>
    </>
  );
}
