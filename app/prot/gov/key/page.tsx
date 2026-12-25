import { redirect } from "next/navigation";
import { requireProtLeader } from "@/lib/auth";
import TopMenu from "@/app/components/TopMenu";
import KeyClient from "./KeyClient";

export default async function ProtKeyPage() {
  const me = await requireProtLeader();
  if (!me) redirect("/");
  return (
    <>
      <div className="mx-auto flex max-w-lg items-center justify-end px-3 pt-4">
        <TopMenu staff={false} restricted={me.restricted} protGov />
      </div>
      <KeyClient />
    </>
  );
}
