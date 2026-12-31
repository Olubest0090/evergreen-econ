import { NextResponse } from "next/server";
import { isProtAlliance } from "@/lib/prot";
import { PREVIEW_COOKIE, previewOwner } from "@/lib/protPreview";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET() {
  return NextResponse.json({ owner: !!(await previewOwner()) });
}

export async function POST(req: Request) {
  if (!(await previewOwner())) return fail("Not allowed", 403);
  const body = await req.json().catch(() => null);
  const allianceId = Number(body?.allianceId);
  if (!(await isProtAlliance(allianceId))) return fail("Not a registered prot");
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PREVIEW_COOKIE, String(allianceId), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 60,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(PREVIEW_COOKIE);
  return res;
}
