import type { ReactNode } from "react";
import { protViewer } from "@/lib/protPreview";
import { getProtName } from "@/lib/prot";
import PreviewGuard from "./PreviewGuard";

export default async function ProtGovLayout({ children }: { children: ReactNode }) {
  const viewer = await protViewer();
  if (!viewer?.preview || viewer.allianceId == null) return <>{children}</>;
  const name = (await getProtName(viewer.allianceId)) ?? `Alliance #${viewer.allianceId}`;
  return (
    <>
      <PreviewGuard name={name} />
      {children}
    </>
  );
}
