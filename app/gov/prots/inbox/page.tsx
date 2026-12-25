import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import TopMenu from "@/app/components/TopMenu";
import InboxClient from "./InboxClient";
import { isOwnerSession } from "@/lib/ownerSecurity";

export default async function ProtInboxPage() {
  const staff = await requireStaff();
  if (!staff) redirect("/login");
  if (!staff.can("requests")) redirect("/gov");
  const owner = await isOwnerSession();
  return (
    <>
      <div className="mx-auto flex max-w-2xl items-center justify-end px-3 pt-4">
        <TopMenu staff restricted={staff.restricted} owner={owner} />
      </div>
      <InboxClient />
    </>
  );
}
