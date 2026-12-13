import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import Nav from "@/app/components/Nav";
import GladixMark from "@/app/components/GladixMark";
import RequestsClient from "./RequestsClient";

export default async function RequestsPage() {
  const me = await getMe();
  if (!me) redirect("/login");
  // Saplings / restricted cannot use grant or warchest requests
  if (me.restricted) redirect("/");
  return (
    <>
      <RequestsClient />
      <div className="px-4 pb-20 pt-2">
        <GladixMark variant="footer" />
      </div>
      <Nav staff={me.staff} restricted={me.restricted} />
    </>
  );
}
