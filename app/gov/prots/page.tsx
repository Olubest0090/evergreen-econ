import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import TopMenu from "@/app/components/TopMenu";
import ProtsClient from "./ProtsClient";
import AdjustPanel from "./AdjustPanel";
import { isOwnerSession } from "@/lib/ownerSecurity";

export default async function ProtsPage() {
  const staff = await requireStaff();
  if (!staff) redirect("/login");
  if (!staff.canManageRoles) redirect("/gov");
  const owner = await isOwnerSession();
  return (
    <>
      <div className="mx-auto flex max-w-2xl items-center justify-between px-3 pt-4">
        <Link href="/gov/prots/inbox" className="btn-ghost text-xs">Prot requests</Link>
        <TopMenu staff restricted={staff.restricted} owner={owner} />
      </div>
      <AdjustPanel />
      <ProtsClient />
    </>
  );
}
