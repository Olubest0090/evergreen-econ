/**
 * Read-only preview of a prot's gov pages, for the site owner only.
 * Only pages and GET handlers use protViewer. Actions keep requireProtGov and
 * requireProtLeader, which the owner never passes, so nothing can be executed.
 */
import { cookies } from "next/headers";
import { requireProtGov, requireStaff, type Me } from "@/lib/auth";
import { isOwnerSession } from "@/lib/ownerSecurity";
import { isProtAlliance } from "@/lib/prot";

export const PREVIEW_COOKIE = "prot_preview";

export type Viewer = Me & { preview: boolean };

export async function previewOwner() {
  if (!(await isOwnerSession())) return null;
  return requireStaff();
}

export async function protViewer(): Promise<Viewer | null> {
  const real = await requireProtGov();
  if (real) return { ...real, preview: false };
  const allianceId = Number((await cookies()).get(PREVIEW_COOKIE)?.value);
  if (!Number.isSafeInteger(allianceId) || allianceId <= 0) return null;
  const owner = await previewOwner();
  if (!owner || !(await isProtAlliance(allianceId))) return null;
  return { ...owner, staff: false, allianceId, protGov: true, protLeader: true, preview: true };
}
