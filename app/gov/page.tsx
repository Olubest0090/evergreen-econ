import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import TopMenu from "@/app/components/TopMenu";
import GovClient from "./GovClient";
import { isOwnerSession } from "@/lib/ownerSecurity";

export default async function GovPage() {
  const me = await getMe();
  if (!me) redirect("/login");
  if (!me.staff) redirect("/");
  const owner = await isOwnerSession();
  return (
    <>
      <div className="mx-auto flex max-w-2xl items-center justify-end px-3 pt-4">
        <TopMenu staff restricted={me.restricted} owner={owner} />
      </div>
      <GovClient owner={owner} />
    </>
  );
}
