import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { getDiscordBotToken } from "@/lib/secrets";
import type { AcademyAccess } from "@/lib/academyAccess";

/**
 * Exam taking for the Academy. Mirrors the Discord bot's rules (utils/academy_db.py,
 * academy_ui.py) on the same acad_* tables:
 *  - questions are copied into the session when it starts;
 *  - members never receive the answer key or guidance;
 *  - submit is one conditional update, so a double click cannot submit twice;
 *  - submissions are posted to the IA channel with a link button that opens the
 *    grading page on this site (needs SITE_URL).
 *
 * Discord ids are bigint: only ever handled as strings (never read back as numbers).
 */

const DISCORD_API = "https://discord.com/api/v10";
export const SHORT_MAX = 400;
export const LONG_MAX = 3500;
export const MAX_EXAM_QUESTIONS = 25;
const LETTERS = "ABCDEFGHIJ";
const SITE_URL = (process.env.SITE_URL || "").trim().replace(/\/+$/, "");
// Same fallback the bot uses until a grading channel is saved in acad_settings.
const FALLBACK_GRADING_CHANNEL =
  process.env.ACADEMY_SUBMISSION_CHANNEL_ID?.trim() || "1581764993341456677";

export class AcademyError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function errorResponse(e: unknown) {
  if (e instanceof AcademyError) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
  console.error("academy error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

export type QType = "mcq" | "tf" | "short" | "long";
export type MemberRow = {
  position: number;
  qtype: QType;
  question: string;
  options: string[] | null;
  marks: number;
  answer: string | null;
};
type FullRow = MemberRow & { guidance: string | null; correct_answer: string | null };

const MEMBER_COLS = "position, qtype, question, options, marks, answer";

export const makeRef = (id: number) => `ACA-${String(id).padStart(5, "0")}`;

function truncate(text: string | null | undefined, limit: number): string {
  const t = (text ?? "").trim();
  return t.length <= limit ? t : t.slice(0, Math.max(limit - 1, 0)).trimEnd() + "…";
}

function fmtMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function optionText(row: Pick<MemberRow, "qtype" | "options">, code: string | null): string {
  if (!code) return "";
  if (row.qtype === "tf") return code === "true" ? "True" : "False";
  if (row.qtype === "mcq") {
    const i = LETTERS.indexOf(code);
    const opts = row.options ?? [];
    return i >= 0 && i < opts.length ? `${code}) ${opts[i]}` : code;
  }
  return code;
}

const QTYPE_LABEL: Record<QType, string> = {
  mcq: "Multiple choice",
  tf: "True / False",
  short: "Short answer",
  long: "Written answer",
};

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

async function gradingChannelId(guildId: string): Promise<string | null> {
  const { data } = await db()
    .from("acad_settings")
    .select("grading_channel_id::text")
    .eq("guild_id", guildId)
    .maybeSingle();
  const v = data ? (data as unknown as { grading_channel_id: string | null }).grading_channel_id : null;
  return v || FALLBACK_GRADING_CHANNEL || null;
}

async function findOpenSession(guildId: string, uid: string, examId: number): Promise<number | null> {
  const { data } = await db()
    .from("acad_sessions")
    .select("id")
    .eq("guild_id", guildId)
    .eq("discord_user_id", uid)
    .eq("exam_id", examId)
    .eq("status", "in_progress")
    .maybeSingle();
  return data ? Number(data.id) : null;
}

type ExamQuestion = {
  position: number;
  question_id: number;
  qtype: QType;
  question: string;
  options: string[] | null;
  marks: number;
  guidance: string | null;
  correct_answer: string | null;
};

/** Active questions of an exam in order, renumbered 1..n (no gaps). */
async function loadExamQuestions(examId: number): Promise<ExamQuestion[]> {
  const { data } = await db()
    .from("acad_exam_questions")
    .select("position, question:acad_questions(*)")
    .eq("exam_id", examId)
    .order("position");
  const out: ExamQuestion[] = [];
  for (const r of (data ?? []) as unknown as { position: number; question: Record<string, unknown> | null }[]) {
    const q = r.question;
    if (!q || !q.active) continue;
    out.push({
      position: 0,
      question_id: Number(q.id),
      qtype: q.qtype as QType,
      question: String(q.question),
      options: (q.options as string[] | null) ?? null,
      marks: Number(q.marks),
      guidance: (q.guidance as string | null) ?? null,
      correct_answer: (q.correct_answer as string | null) ?? null,
    });
  }
  return out.slice(0, MAX_EXAM_QUESTIONS).map((q, i) => ({ ...q, position: i + 1 }));
}

async function blockedReason(
  guildId: string,
  uid: string,
  examId: number,
  allowRetake: boolean
): Promise<string | null> {
  const { data: last } = await db()
    .from("acad_submissions")
    .select("id, status")
    .eq("guild_id", guildId)
    .eq("discord_user_id", uid)
    .eq("exam_id", examId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last && (last.status === "pending" || last.status === "graded") && !allowRetake) {
    return last.status === "pending"
      ? `Your submission ${makeRef(Number(last.id))} is waiting for IA to grade it.`
      : `You've already completed this exam (${makeRef(Number(last.id))}). Ask IA if you need to retake it.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Intro, start, load
// ---------------------------------------------------------------------------

export async function getExamIntro(access: AcademyAccess, examId: number) {
  const { guildId, me } = access;
  const { data: exam } = await db()
    .from("acad_exams")
    .select("id, title, instructions, active, allow_retake")
    .eq("guild_id", guildId)
    .eq("id", examId)
    .maybeSingle();
  if (!exam || !exam.active) return null;
  const open = await findOpenSession(guildId, me.discordId, examId);
  const questions = await loadExamQuestions(examId);
  const blocked = open ? null : await blockedReason(guildId, me.discordId, examId, !!exam.allow_retake);
  return {
    title: String(exam.title),
    instructions: (exam.instructions as string | null) ?? null,
    questionCount: questions.length,
    totalMarks: questions.reduce((n, q) => n + q.marks, 0),
    resume: open !== null,
    blocked,
  };
}

export async function startExam(access: AcademyAccess, examId: number): Promise<{ sessionId: number }> {
  const supa = db();
  const { guildId, me } = access;
  const uid = me.discordId;

  const { data: exam } = await supa
    .from("acad_exams")
    .select("id, active, allow_retake")
    .eq("guild_id", guildId)
    .eq("id", examId)
    .maybeSingle();
  if (!exam || !exam.active) throw new AcademyError("That exam isn't open right now.", 404);
  if (!(await gradingChannelId(guildId))) {
    throw new AcademyError("Exams aren't open yet: the IA grading channel isn't set.", 409);
  }

  const open = await findOpenSession(guildId, uid, examId);
  if (open) return { sessionId: open };

  const blocked = await blockedReason(guildId, uid, examId, !!exam.allow_retake);
  if (blocked) throw new AcademyError(blocked, 409);

  const questions = await loadExamQuestions(examId);
  if (questions.length === 0) throw new AcademyError("This exam has no active questions yet.", 409);

  const { data: session, error } = await supa
    .from("acad_sessions")
    .insert({ guild_id: guildId, discord_user_id: uid, exam_id: examId })
    .select("id")
    .single();
  if (error || !session) {
    if (error?.code === "23505") {
      // double click: the other request already created it
      const again = await findOpenSession(guildId, uid, examId);
      if (again) return { sessionId: again };
    }
    throw error ?? new Error("session insert failed");
  }
  const sessionId = Number(session.id);

  const snapshot = questions.map((q) => ({
    session_id: sessionId,
    position: q.position,
    question_id: q.question_id,
    qtype: q.qtype,
    question: q.question,
    options: q.options,
    marks: q.marks,
    guidance: q.guidance,
    correct_answer: q.correct_answer,
  }));
  const { error: snapErr } = await supa.from("acad_answers").insert(snapshot);
  if (snapErr) {
    await supa
      .from("acad_sessions")
      .update({ status: "abandoned" })
      .eq("id", sessionId)
      .eq("status", "in_progress"); // never leave a half-built session behind
    throw snapErr;
  }
  return { sessionId };
}

/** The member's own open session, with questions but never the key. null if not theirs / not open. */
export async function loadSession(access: AcademyAccess, sessionId: number) {
  const supa = db();
  const { data: s } = await supa
    .from("acad_sessions")
    .select("id, exam_id, status, current_index")
    .eq("id", sessionId)
    .eq("guild_id", access.guildId)
    .eq("discord_user_id", access.me.discordId)
    .maybeSingle();
  if (!s || s.status !== "in_progress") return null;
  const [{ data: rows }, { data: exam }] = await Promise.all([
    supa.from("acad_answers").select(MEMBER_COLS).eq("session_id", sessionId).order("position"),
    supa.from("acad_exams").select("title").eq("id", s.exam_id).maybeSingle(),
  ]);
  const list = ((rows ?? []) as MemberRow[]).map((r) => ({ ...r, marks: Number(r.marks) }));
  if (list.length === 0) return null;
  return {
    id: Number(s.id),
    examTitle: exam ? String(exam.title) : "Exam",
    currentIndex: Math.min(Math.max(Number(s.current_index) || 1, 1), list.length),
    rows: list,
  };
}

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

export async function saveAnswer(
  access: AcademyAccess,
  sessionId: number,
  position: number,
  rawAnswer: string,
  nextIndex?: number
): Promise<void> {
  const supa = db();
  const answer = String(rawAnswer ?? "").trim();
  if (!answer) throw new AcademyError("Write an answer first.");

  const { data: s } = await supa
    .from("acad_sessions")
    .select("id, status")
    .eq("id", sessionId)
    .eq("guild_id", access.guildId)
    .eq("discord_user_id", access.me.discordId)
    .maybeSingle();
  if (!s || s.status !== "in_progress") {
    throw new AcademyError("This attempt is no longer open, so your answer was not saved.", 409);
  }
  const { data: row } = await supa
    .from("acad_answers")
    .select("qtype, options")
    .eq("session_id", sessionId)
    .eq("position", position)
    .maybeSingle();
  if (!row) throw new AcademyError("Question not found.", 404);

  if (row.qtype === "mcq") {
    const n = ((row.options as string[] | null) ?? []).length;
    if (answer.length !== 1 || LETTERS.indexOf(answer) < 0 || LETTERS.indexOf(answer) >= n) {
      throw new AcademyError("Pick one of the options.");
    }
  } else if (row.qtype === "tf") {
    if (answer !== "true" && answer !== "false") throw new AcademyError("Pick True or False.");
  } else {
    const max = row.qtype === "long" ? LONG_MAX : SHORT_MAX;
    if (answer.length > max) throw new AcademyError(`Answers are limited to ${max} characters.`);
  }

  const { error } = await supa
    .from("acad_answers")
    .update({ answer, answered_at: new Date().toISOString() })
    .eq("session_id", sessionId)
    .eq("position", position);
  if (error) throw error;

  if (nextIndex && Number.isInteger(nextIndex) && nextIndex > 0) {
    await supa
      .from("acad_sessions")
      .update({ current_index: nextIndex })
      .eq("id", sessionId)
      .eq("status", "in_progress");
  }
}

export async function discardSession(access: AcademyAccess, sessionId: number): Promise<void> {
  const { data } = await db()
    .from("acad_sessions")
    .update({ status: "abandoned" })
    .eq("id", sessionId)
    .eq("guild_id", access.guildId)
    .eq("discord_user_id", access.me.discordId)
    .eq("status", "in_progress")
    .select("id");
  if (!data || data.length === 0) throw new AcademyError("This attempt was already closed.", 409);
}

// ---------------------------------------------------------------------------
// Submit
// ---------------------------------------------------------------------------

function autoMark(r: FullRow): { marks: number; verdict: "correct" | "incorrect" } | null {
  if (r.qtype !== "mcq" && r.qtype !== "tf") return null;
  if (!r.correct_answer) return null;
  return r.answer === r.correct_answer
    ? { marks: r.marks, verdict: "correct" }
    : { marks: 0, verdict: "incorrect" };
}

function questionBlock(r: FullRow): string {
  const lines = [
    `**Q${r.position}** · ${QTYPE_LABEL[r.qtype] ?? "?"} · ${fmtMarks(r.marks)} mark(s)`,
    truncate(r.question, 600),
  ];
  if (r.qtype === "mcq") (r.options ?? []).forEach((o, i) => lines.push(`${LETTERS[i]}) ${o}`));
  const shown = r.qtype === "mcq" || r.qtype === "tf" ? optionText(r, r.answer) : (r.answer ?? "");
  lines.push("**Answer:** " + (shown ? truncate(shown, 3000) : "*(no answer)*"));
  if ((r.qtype === "mcq" || r.qtype === "tf") && r.correct_answer) {
    lines.push("**Key:** " + optionText(r, r.correct_answer));
  }
  if (r.guidance) lines.push("**Guidance:** " + truncate(r.guidance, 500));
  return lines.join("\n");
}

function chunkBlocks(blocks: string[], limit = 3800): string[] {
  const out: string[] = [];
  let cur = "";
  for (let block of blocks) {
    if (block.length > limit) block = block.slice(0, limit - 1) + "…";
    if (cur && cur.length + 2 + block.length > limit) {
      out.push(cur);
      cur = block;
    } else {
      cur = cur ? `${cur}\n\n${block}` : block;
    }
  }
  if (cur) out.push(cur);
  return out;
}

async function postToIa(a: {
  channelId: string;
  submissionId: number;
  uid: string;
  username: string;
  nationId: number | null;
  examTitle: string;
  subjectName: string | null;
  totalMarks: number;
  full: FullRow[];
}): Promise<string | null> {
  const token = await getDiscordBotToken();
  if (!token) return null;
  const headers = { Authorization: `Bot ${token}`, "Content-Type": "application/json" };
  const url = `${DISCORD_API}/channels/${a.channelId}/messages`;
  const ref = makeRef(a.submissionId);

  let got = 0;
  let max = 0;
  let n = 0;
  for (const r of a.full) {
    const am = autoMark(r);
    if (am) {
      n += 1;
      got += am.marks;
      max += r.marks;
    }
  }
  const fields = [
    { name: "Member", value: `<@${a.uid}> (${a.username})\nID \`${a.uid}\``, inline: true },
    {
      name: "P&W nation",
      value: a.nationId ? `[${a.nationId}](https://politicsandwar.com/nation/id=${a.nationId})` : "Not linked",
      inline: true,
    },
    { name: "Subject", value: a.subjectName || "—", inline: true },
    { name: "Submitted", value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: true },
    { name: "Total marks", value: String(a.totalMarks), inline: true },
    { name: "Reference", value: `\`${ref}\``, inline: true },
    ...(n
      ? [
          {
            name: "Auto-marking assist (MCQ / true-false only)",
            value: `${fmtMarks(got)}/${fmtMarks(max)} across ${n} question(s). Suggestion only: IA can change any mark.`,
            inline: false,
          },
        ]
      : []),
    { name: "Status", value: "⏳ Awaiting IA grading", inline: false },
  ];

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      embeds: [
        {
          title: truncate(`📝 ${ref} · ${a.examTitle}`, 250),
          color: 0xf59e0b,
          fields,
          footer: { text: "Evergreen Academy · IA only" },
        },
      ],
      // Link button to the grading page on the site (a link button needs no bot handler).
      components: SITE_URL
        ? [
            {
              type: 1,
              components: [
                {
                  type: 2,
                  style: 5,
                  label: "Open grading on the site",
                  url: `${SITE_URL}/academy/admin/grade/${a.submissionId}`,
                },
              ],
            },
          ]
        : [],
      allowed_mentions: { parse: [] },
    }),
  });
  if (!res.ok) {
    console.error("academy IA post failed:", res.status, await res.text().catch(() => ""));
    return null;
  }
  const msg = (await res.json()) as { id?: string };
  if (!msg.id) return null;

  const pages = chunkBlocks(a.full.map(questionBlock));
  for (let i = 0; i < pages.length; i++) {
    const r2 = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        embeds: [{ title: `${ref} · answers (${i + 1}/${pages.length})`, description: pages[i], color: 0x3b82f6 }],
        allowed_mentions: { parse: [] },
      }),
    });
    if (!r2.ok) console.error("academy IA answers page failed:", r2.status);
  }
  return msg.id;
}

export async function submitExam(
  access: AcademyAccess,
  sessionId: number
): Promise<{ ref: string; delivered: boolean }> {
  const supa = db();
  const { guildId, me } = access;
  const uid = me.discordId;

  const { data: s } = await supa
    .from("acad_sessions")
    .select("id, exam_id, status")
    .eq("id", sessionId)
    .eq("guild_id", guildId)
    .eq("discord_user_id", uid)
    .maybeSingle();
  if (!s) throw new AcademyError("That attempt isn't yours.", 403);
  if (s.status !== "in_progress") throw new AcademyError("This exam was already submitted.", 409);

  const { data: fullData } = await supa
    .from("acad_answers")
    .select("position, qtype, question, options, marks, guidance, correct_answer, answer")
    .eq("session_id", sessionId)
    .order("position");
  const full = ((fullData ?? []) as FullRow[]).map((r) => ({ ...r, marks: Number(r.marks) }));
  if (full.length === 0 || full.some((r) => !(r.answer ?? "").trim())) {
    throw new AcademyError("Some questions are still unanswered.");
  }

  // Only ONE caller can flip in_progress -> submitted.
  const { data: claimed } = await supa
    .from("acad_sessions")
    .update({ status: "submitted", submitted_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("discord_user_id", uid)
    .eq("status", "in_progress")
    .select("id");
  if (!claimed || claimed.length === 0) throw new AcademyError("This exam was already submitted.", 409);

  const reopen = async () => {
    await supa
      .from("acad_sessions")
      .update({ status: "in_progress", submitted_at: null })
      .eq("id", sessionId)
      .eq("status", "submitted");
  };

  let submissionId: number;
  let examTitle = "Exam";
  let subjectName: string | null = null;
  const totalMarks = full.reduce((n, r) => n + r.marks, 0);
  try {
    const { data: exam } = await supa
      .from("acad_exams")
      .select("title, subject_id")
      .eq("id", s.exam_id)
      .maybeSingle();
    if (exam) {
      examTitle = String(exam.title);
      const { data: subj } = await supa
        .from("acad_subjects")
        .select("name")
        .eq("id", exam.subject_id)
        .maybeSingle();
      subjectName = subj ? String(subj.name) : null;
    }
    const { data: sub, error } = await supa
      .from("acad_submissions")
      .insert({
        guild_id: guildId,
        session_id: sessionId,
        discord_user_id: uid,
        discord_username: me.username,
        nation_id: me.nationId,
        exam_id: s.exam_id,
        exam_title: examTitle,
        subject_name: subjectName,
        total_marks: totalMarks,
      })
      .select("id")
      .single();
    if (error || !sub) throw error ?? new Error("submission insert failed");
    submissionId = Number(sub.id);
  } catch (e) {
    console.error("academy: creating submission failed, reopening session", sessionId, e);
    await reopen().catch((e2) => console.error("academy: reopen failed", e2));
    throw new AcademyError("Something went wrong and nothing was submitted. Your answers are safe: try again.", 500);
  }

  // Automatic assist for MCQ / true-false. IA can change every mark.
  try {
    const marks = full.flatMap((r) => {
      const am = autoMark(r);
      return am
        ? [
            {
              submission_id: submissionId,
              position: r.position,
              marks_awarded: am.marks,
              verdict: am.verdict,
              feedback: null,
              auto: true,
              graded_by: null,
              updated_at: new Date().toISOString(),
            },
          ]
        : [];
    });
    if (marks.length) {
      await supa.from("acad_answer_marks").upsert(marks, { onConflict: "submission_id,position" });
    }
  } catch (e) {
    console.error("academy: auto-marks failed (IA can still mark by hand)", e);
  }

  let delivered = false;
  try {
    const channelId = await gradingChannelId(guildId);
    if (channelId) {
      const messageId = await postToIa({
        channelId,
        submissionId,
        uid,
        username: me.username,
        nationId: me.nationId,
        examTitle,
        subjectName,
        totalMarks,
        full,
      });
      if (messageId) {
        await supa
          .from("acad_submissions")
          .update({ grading_channel_id: channelId, grading_message_id: messageId })
          .eq("id", submissionId);
        delivered = true;
      }
    }
  } catch (e) {
    console.error("academy: posting to IA failed", e);
  }
  return { ref: makeRef(submissionId), delivered };
}
