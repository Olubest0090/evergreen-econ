import { NextResponse } from "next/server";
import { getAcademyAccess } from "@/lib/academyAccess";
import { discardSession, errorResponse } from "@/lib/academyExam";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const access = await getAcademyAccess();
  if (!access) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  try {
    const sid = Number((await ctx.params).id);
    if (!Number.isInteger(sid)) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    await discardSession(access, sid);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
