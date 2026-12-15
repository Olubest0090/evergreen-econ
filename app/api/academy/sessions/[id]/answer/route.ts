import { NextResponse } from "next/server";
import { getAcademyAccess } from "@/lib/academyAccess";
import { errorResponse, saveAnswer } from "@/lib/academyExam";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const access = await getAcademyAccess();
  if (!access) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  try {
    const sid = Number((await ctx.params).id);
    const body = (await req.json().catch(() => ({}))) as {
      position?: unknown;
      answer?: unknown;
      next?: unknown;
    };
    const position = Number(body.position);
    if (!Number.isInteger(sid) || !Number.isInteger(position) || position <= 0) {
      return NextResponse.json({ error: "Bad request." }, { status: 400 });
    }
    const next = body.next === undefined ? undefined : Number(body.next);
    await saveAnswer(access, sid, position, String(body.answer ?? ""), next);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
