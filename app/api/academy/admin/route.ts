import { NextResponse } from "next/server";
import { getAcademyAccess } from "@/lib/academyAccess";
import { adminAction } from "@/lib/academyAdmin";
import { errorResponse } from "@/lib/academyExam";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const access = await getAcademyAccess();
  if (!access || !access.ia) return NextResponse.json({ error: "Only IA can do that." }, { status: 403 });
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return NextResponse.json(await adminAction(access, body));
  } catch (e) {
    return errorResponse(e);
  }
}
