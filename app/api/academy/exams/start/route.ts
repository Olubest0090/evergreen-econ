import { NextResponse } from "next/server";
import { getAcademyAccess } from "@/lib/academyAccess";
import { errorResponse, startExam } from "@/lib/academyExam";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const access = await getAcademyAccess();
  if (!access) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  try {
    const body = (await req.json().catch(() => ({}))) as { examId?: unknown };
    const examId = Number(body.examId);
    if (!Number.isInteger(examId) || examId <= 0) {
      return NextResponse.json({ error: "Bad exam." }, { status: 400 });
    }
    return NextResponse.json(await startExam(access, examId));
  } catch (e) {
    return errorResponse(e);
  }
}
