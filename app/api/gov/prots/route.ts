import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { listProts } from "@/lib/prot";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Only those who can manage roles may see or change the prot list. */
async function gate() {
  const s = await requireStaff();
  return s?.canManageRoles ? s : null;
}

export async function GET() {
  if (!(await gate())) return fail("Not allowed", 403);
  try {
    return NextResponse.json({ prots: await listProts() });
  } catch {
    return fail("Could not load prots", 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await gate();
  if (!staff) return fail("Not allowed", 403);
  const body = await req.json().catch(() => null);
  const id = Number(body?.allianceId);
  const name = String(body?.name ?? "").trim().slice(0, 80);
  if (!Number.isSafeInteger(id) || id <= 0 || !name) return fail("Enter an alliance ID and name", 400);
  const { error } = await db()
    .from("econ_prots")
    .upsert({ alliance_id: id, name, added_by: staff.discordId });
  return error ? fail("Could not save", 500) : NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await gate())) return fail("Not allowed", 403);
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) return fail("Bad ID", 400);
  const { error } = await db().from("econ_prots").delete().eq("alliance_id", id);
  return error ? fail("Could not remove", 500) : NextResponse.json({ ok: true });
}
