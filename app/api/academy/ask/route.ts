import { NextResponse } from "next/server";
import { getAcademyAccess } from "@/lib/academyAccess";
import { ASK_COOLDOWN_MS, ASK_MAX_QUESTION, tutorAnswer } from "@/lib/academyTutor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Best-effort per-member cooldown (per server instance).
const lastAsk = new Map<string, number>();

export async function POST(req: Request) {
  const access = await getAcademyAccess();
  if (!access) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { question?: unknown };
  const question = String(body.question ?? "").trim();
  if (question.length < 3) return NextResponse.json({ error: "Ask a bit more than that." }, { status: 400 });
  if (question.length > ASK_MAX_QUESTION) {
    return NextResponse.json({ error: `Questions are limited to ${ASK_MAX_QUESTION} characters.` }, { status: 400 });
  }

  const now = Date.now();
  const key = access.me.discordId;
  const prev = lastAsk.get(key) ?? 0;
  if (now - prev < ASK_COOLDOWN_MS) {
    const wait = Math.ceil((ASK_COOLDOWN_MS - (now - prev)) / 1000);
    return NextResponse.json({ error: `Give me ${wait}s between questions.` }, { status: 429 });
  }
  lastAsk.set(key, now);
  if (lastAsk.size > 500) {
    for (const [k, v] of lastAsk) if (now - v > 300_000) lastAsk.delete(k);
  }

  try {
    return NextResponse.json(await tutorAnswer(access.guildId, question));
  } catch (e) {
    console.error("tutor failed:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
