import { NextResponse } from "next/server";
import { getAcademyAccess } from "@/lib/academyAccess";

export const dynamic = "force-dynamic";

/** Used by the menu to decide whether to show the Academy link. */
export async function GET() {
  const access = await getAcademyAccess();
  return NextResponse.json(
    { allowed: !!access, sapling: !!access?.sapling, ia: !!access?.ia },
    { headers: { "Cache-Control": "no-store" } }
  );
}
