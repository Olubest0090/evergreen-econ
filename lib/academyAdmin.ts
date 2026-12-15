import { db } from "@/lib/supabase";
import { getDiscordBotToken } from "@/lib/secrets";
import { AcademyError, makeRef } from "@/lib/academyExam";
import type { AcademyAccess } from "@/lib/academyAccess";

/**
 * Staff (IA) tools for the Academy: subjects, materials, questions, exams and grading.
 * Same acad_* tables and same rules as the Discord bot's /academy-admin and grading panel.
 * Every entry point requires access.ia. Discord ids stay strings (bigint safety).
 */

const API = "https://discord.com/api/v10";
const LETTERS = "ABCDEFGHIJ";
const QTYPES = ["mcq", "tf", "short", "long"] as const;
const DOC_TYPES = ["official", "mechanics", "community"] as const;
const DIFFS = ["easy", "medium", "hard"] as const;
const MAX_EXAM_QUESTIONS = 25;

export type SubjectRow = { id: number; slug: string; name: string; description: string | null; active: boolean };
export type MaterialRow = {
  id: number;
  subject_id: number;
  title: string;
  url: string;
  doc_type: (typeof DOC_TYPES)[number];
  active: boolean;
};
export type QuestionRow = {
  id: number;
  subject_id: number;
  qtype: (typeof QTYPES)[number];
  question: string;
  marks: number;
  difficulty: string;
  active: boolean;
};
export type ExamRow = {
  id: number;
  title: string;
  subject_id: number;
  active: boolean;
  allow_retake: boolean;
  questionIds: number[];
};
export type SubmissionRow = {
  id: number;
  exam_title: string;
  status: "pending" | "graded" | "resubmit_requested";
  total_marks: number;
  final_score: number | null;
  submitted_at: string;
  discord_username: string | null;
};
export type GradeAnswer = {
  position: number;
  qtype: (typeof QTYPES)[number];
  question: string;
  options: string[] | null;
  marks: number;
  answer: string | null;
  guidance: string | null;
  correct_answer: string | null;
};
export type GradeMark = {
  position: number;
  marks_awarded: number;
  verdict: string;
  feedback: string | null;
  auto: boolean;
};

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function requireIa(a: AcademyAccess) {
  if (!a.ia) throw new AcademyError("Only IA can do that.", 403);
}

function text(v: unknown, label: string, min: number, max: number): string {
  const s = String(v ?? "").trim();
  if (s.length < min) throw new AcademyError(`${label} is required.`);
  if (s.length > max) throw new AcademyError(`${label} must be ${max} characters or fewer.`);
  return s;
}

function posInt(v: unknown, label: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new AcademyError(`Bad ${label}.`);
  return n;
}

function oneOf<T extends string>(v: unknown, list: readonly T[], label: string): T {
  const s = String(v ?? "");
  if (!(list as readonly string[]).includes(s)) throw new AcademyError(`Bad ${label}.`);
  return s as T;
}

function slugify(t: string): string {
  return t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";
}

function truncate(t: string | null | undefined, n: number): string {
  const s = (t ?? "").trim();
  return s.length <= n ? s : s.slice(0, Math.max(n - 1, 0)).trimEnd() + "…";
}

function fmtMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function parseOptions(raw: string): string[] {
  const options = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\(?[A-Ja-j0-9]{1,2}[).:-])\s+/, "").trim())
    .filter(Boolean);
  if (options.length < 2 || options.length > LETTERS.length) {
    throw new AcademyError("Give between 2 and 10 options, one per line.");
  }
  if (options.some((o) => o.length > 100)) throw new AcademyError("Each option must be 100 characters or fewer.");
  return options;
}

function normaliseKey(qtype: string, raw: string, optionCount: number): string | null {
  if (qtype === "short" || qtype === "long") return null;
  const r = raw.trim();
  if (!r) throw new AcademyError("This question type needs a correct answer.");
  if (qtype === "tf") {
    const v = r.toLowerCase();
    if (["true", "t", "yes"].includes(v)) return "true";
    if (["false", "f", "no"].includes(v)) return "false";
    throw new AcademyError("For true/false, the correct answer must be True or False.");
  }
  const letter = r.toUpperCase().slice(0, 1);
  if (LETTERS.indexOf(letter) < 0 || LETTERS.indexOf(letter) >= optionCount) {
    throw new AcademyError(`The correct answer must be a letter from A to ${LETTERS[optionCount - 1]}.`);
  }
  return letter;
}

function verdictFor(awarded: number, max: number): "correct" | "partial" | "incorrect" {
  if (awarded <= 0) return "incorrect";
  return awarded >= max ? "correct" : "partial";
}

const ICON: Record<string, string> = { correct: "✅", partial: "🟡", incorrect: "❌" };

// ---------------------------------------------------------------------------
// loaders
// ---------------------------------------------------------------------------

export async function loadAdmin(access: AcademyAccess, tab: string) {
  requireIa(access);
  const supa = db();
  const g = access.guildId;
  const out = {
    subjects: [] as SubjectRow[],
    materials: [] as MaterialRow[],
    questions: [] as QuestionRow[],
    exams: [] as ExamRow[],
    submissions: [] as SubmissionRow[],
  };

  const { data: subjects } = await supa
    .from("acad_subjects")
    .select("id, slug, name, description, active")
    .eq("guild_id", g)
    .order("sort_order")
    .order("id");
  out.subjects = (subjects ?? []) as SubjectRow[];

  if (tab === "materials") {
    const { data } = await supa
      .from("acad_materials")
      .select("id, subject_id, title, url, doc_type, active")
      .eq("guild_id", g)
      .order("id");
    out.materials = (data ?? []) as MaterialRow[];
  }

  if (tab === "questions" || tab === "exams") {
    const { data } = await supa
      .from("acad_questions")
      .select("id, subject_id, qtype, question, marks, difficulty, active")
      .eq("guild_id", g)
      .order("id")
      .limit(300);
    out.questions = ((data ?? []) as QuestionRow[]).map((q) => ({ ...q, marks: Number(q.marks) }));
  }

  if (tab === "exams") {
    const { data: exams } = await supa
      .from("acad_exams")
      .select("id, title, subject_id, active, allow_retake")
      .eq("guild_id", g)
      .order("id");
    const list = (exams ?? []) as Omit<ExamRow, "questionIds">[];
    const ids = list.map((e) => e.id);
    const links: { exam_id: number; question_id: number; position: number }[] = [];
    if (ids.length) {
      const { data } = await supa
        .from("acad_exam_questions")
        .select("exam_id, question_id, position")
        .in("exam_id", ids)
        .order("position");
      links.push(...((data ?? []) as typeof links));
    }
    out.exams = list.map((e) => ({
      ...e,
      questionIds: links.filter((l) => Number(l.exam_id) === Number(e.id)).map((l) => Number(l.question_id)),
    }));
  }

  if (tab === "grading") {
    const { data } = await supa
      .from("acad_submissions")
      .select("id, exam_title, status, total_marks, final_score, submitted_at, discord_username")
      .eq("guild_id", g)
      .order("id", { ascending: false })
      .limit(60);
    out.submissions = ((data ?? []) as SubmissionRow[]).map((s) => ({
      ...s,
      final_score: s.final_score === null ? null : Number(s.final_score),
    }));
  }
  return out;
}

export async function loadGrade(access: AcademyAccess, submissionId: number) {
  requireIa(access);
  const supa = db();
  const { data: sub } = await supa
    .from("acad_submissions")
    .select("id, session_id, status, exam_title, subject_name, total_marks, discord_username, submitted_at")
    .eq("guild_id", access.guildId)
    .eq("id", submissionId)
    .maybeSingle();
  if (!sub) return null;
  const [{ data: answers }, { data: marks }] = await Promise.all([
    supa
      .from("acad_answers")
      .select("position, qtype, question, options, marks, answer, guidance, correct_answer")
      .eq("session_id", sub.session_id)
      .order("position"),
    supa
      .from("acad_answer_marks")
      .select("position, marks_awarded, verdict, feedback, auto")
      .eq("submission_id", submissionId)
      .order("position"),
  ]);
  return {
    id: Number(sub.id),
    status: sub.status as SubmissionRow["status"],
    examTitle: String(sub.exam_title),
    subjectName: (sub.subject_name as string | null) ?? null,
    username: (sub.discord_username as string | null) ?? null,
    totalMarks: Number(sub.total_marks),
    answers: ((answers ?? []) as GradeAnswer[]).map((a) => ({ ...a, marks: Number(a.marks) })),
    marks: ((marks ?? []) as GradeMark[]).map((m) => ({ ...m, marks_awarded: Number(m.marks_awarded) })),
  };
}

// ---------------------------------------------------------------------------
// actions
// ---------------------------------------------------------------------------

export async function adminAction(access: AcademyAccess, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  requireIa(access);
  const supa = db();
  const g = access.guildId;
  const uid = access.me.discordId;
  const action = String(body.action ?? "");

  const toggle = async (table: string, id: number, active: boolean, what: string) => {
    const { data, error } = await supa.from(table).update({ active }).eq("guild_id", g).eq("id", id).select("id");
    if (error) throw error;
    if (!data || data.length === 0) throw new AcademyError(`${what} not found.`, 404);
  };
  const subjectExists = async (id: number) => {
    const { data } = await supa.from("acad_subjects").select("id").eq("guild_id", g).eq("id", id).maybeSingle();
    if (!data) throw new AcademyError("Subject not found.", 404);
  };

  switch (action) {
    case "subject.add": {
      const name = text(body.name, "Name", 2, 80);
      const description = text(body.description ?? "", "Description", 0, 200) || null;
      const { data: last } = await supa
        .from("acad_subjects")
        .select("sort_order")
        .eq("guild_id", g)
        .order("sort_order", { ascending: false })
        .limit(1)
        .maybeSingle();
      const { error } = await supa.from("acad_subjects").insert({
        guild_id: g,
        slug: slugify(name),
        name,
        description,
        sort_order: (Number(last?.sort_order) || 0) + 1,
      });
      if (error?.code === "23505") throw new AcademyError("A subject with that name already exists.", 409);
      if (error) throw error;
      return { ok: true };
    }
    case "subject.toggle":
      await toggle("acad_subjects", posInt(body.id, "subject"), !!body.active, "Subject");
      return { ok: true };

    case "material.add": {
      const subjectId = posInt(body.subjectId, "subject");
      await subjectExists(subjectId);
      const title = text(body.title, "Title", 2, 120);
      const url = text(body.url, "Link", 8, 500);
      if (!/^https?:\/\/[^\s<>]+$/i.test(url)) throw new AcademyError("The link must start with http:// or https://");
      const docType = oneOf(body.docType, DOC_TYPES, "document type");
      const keywords = text(body.keywords ?? "", "Keywords", 0, 300) || null;
      const { error } = await supa
        .from("acad_materials")
        .insert({ guild_id: g, subject_id: subjectId, title, url, doc_type: docType, keywords });
      if (error?.code === "23505") throw new AcademyError("That link is already in this subject.", 409);
      if (error) throw error;
      return { ok: true };
    }
    case "material.toggle":
      await toggle("acad_materials", posInt(body.id, "material"), !!body.active, "Material");
      return { ok: true };

    case "question.add": {
      const subjectId = posInt(body.subjectId, "subject");
      await subjectExists(subjectId);
      const qtype = oneOf(body.qtype, QTYPES, "question type");
      const marks = posInt(body.marks, "marks");
      if (marks > 100) throw new AcademyError("Marks must be between 1 and 100.");
      const difficulty = oneOf(body.difficulty ?? "medium", DIFFS, "difficulty");
      const question = text(body.question, "Question", 3, 1500);
      const options = qtype === "mcq" ? parseOptions(String(body.options ?? "")) : null;
      const correct = normaliseKey(qtype, String(body.correct ?? ""), options?.length ?? 0);
      const guidance = text(body.guidance ?? "", "Guidance", 0, 1000) || null;
      const source = text(body.source ?? "", "Source", 0, 200) || null;
      const { error } = await supa.from("acad_questions").insert({
        guild_id: g,
        created_by: uid,
        subject_id: subjectId,
        qtype,
        question,
        options,
        correct_answer: correct,
        guidance,
        difficulty,
        marks,
        source_material: source,
      });
      if (error) throw error;
      return { ok: true };
    }
    case "question.toggle":
      await toggle("acad_questions", posInt(body.id, "question"), !!body.active, "Question");
      return { ok: true };

    case "exam.create": {
      const subjectId = posInt(body.subjectId, "subject");
      await subjectExists(subjectId);
      const title = text(body.title, "Title", 3, 100);
      const instructions = text(body.instructions ?? "", "Instructions", 0, 1500) || null;
      const { error } = await supa.from("acad_exams").insert({
        guild_id: g,
        created_by: uid,
        slug: slugify(title),
        title,
        subject_id: subjectId,
        instructions,
        allow_retake: !!body.allowRetake,
        active: false,
      });
      if (error?.code === "23505") throw new AcademyError("An exam with that title already exists.", 409);
      if (error) throw error;
      return { ok: true };
    }
    case "exam.addQuestion": {
      const examId = posInt(body.examId, "exam");
      const questionId = posInt(body.questionId, "question");
      const [{ data: exam }, { data: q }] = await Promise.all([
        supa.from("acad_exams").select("id").eq("guild_id", g).eq("id", examId).maybeSingle(),
        supa.from("acad_questions").select("id").eq("guild_id", g).eq("id", questionId).maybeSingle(),
      ]);
      if (!exam || !q) throw new AcademyError("Exam or question not found.", 404);
      for (let attempt = 0; attempt < 2; attempt++) {
        const { data: links } = await supa
          .from("acad_exam_questions")
          .select("question_id, position")
          .eq("exam_id", examId);
        const list = (links ?? []) as { question_id: number; position: number }[];
        if (list.some((l) => Number(l.question_id) === questionId)) {
          throw new AcademyError("That question is already in this exam.");
        }
        if (list.length >= MAX_EXAM_QUESTIONS) {
          throw new AcademyError(`An exam can hold at most ${MAX_EXAM_QUESTIONS} questions.`);
        }
        const position = Math.max(0, ...list.map((l) => Number(l.position))) + 1;
        const { error } = await supa
          .from("acad_exam_questions")
          .insert({ exam_id: examId, question_id: questionId, position });
        if (!error) return { ok: true };
        if (error.code !== "23505" || attempt === 1) throw error;
      }
      return { ok: true };
    }
    case "exam.removeQuestion": {
      const examId = posInt(body.examId, "exam");
      const questionId = posInt(body.questionId, "question");
      const { data: exam } = await supa.from("acad_exams").select("id").eq("guild_id", g).eq("id", examId).maybeSingle();
      if (!exam) throw new AcademyError("Exam not found.", 404);
      const { error } = await supa
        .from("acad_exam_questions")
        .delete()
        .eq("exam_id", examId)
        .eq("question_id", questionId);
      if (error) throw error;
      return { ok: true };
    }
    case "exam.toggle": {
      const examId = posInt(body.examId, "exam");
      const active = !!body.active;
      if (active) {
        const { count } = await supa
          .from("acad_exam_questions")
          .select("question_id", { count: "exact", head: true })
          .eq("exam_id", examId);
        if (!count) throw new AcademyError("Add questions before opening this exam.");
      }
      await toggle("acad_exams", examId, active, "Exam");
      return { ok: true };
    }

    case "grade.mark": {
      const submissionId = posInt(body.submissionId, "submission");
      const position = posInt(body.position, "question");
      const { data: sub } = await supa
        .from("acad_submissions")
        .select("id, session_id, status")
        .eq("guild_id", g)
        .eq("id", submissionId)
        .maybeSingle();
      if (!sub) throw new AcademyError("Submission not found.", 404);
      if (sub.status !== "pending") throw new AcademyError("This submission is already closed.", 409);
      const { data: ans } = await supa
        .from("acad_answers")
        .select("marks")
        .eq("session_id", sub.session_id)
        .eq("position", position)
        .maybeSingle();
      if (!ans) throw new AcademyError("Question not found.", 404);
      const max = Number(ans.marks);
      const awarded = Math.round(Number(body.marks) * 100) / 100;
      if (!Number.isFinite(awarded) || awarded < 0 || awarded > max) {
        throw new AcademyError(`Marks must be between 0 and ${max}.`);
      }
      const feedback = text(body.feedback ?? "", "Feedback", 0, 500) || null;
      const { error } = await supa.from("acad_answer_marks").upsert(
        {
          submission_id: submissionId,
          position,
          marks_awarded: awarded,
          verdict: verdictFor(awarded, max),
          feedback,
          auto: false,
          graded_by: uid,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "submission_id,position" }
      );
      if (error) throw error;
      return { ok: true };
    }
    case "grade.finish":
      return completeSubmission(access, posInt(body.submissionId, "submission"), "graded", text(body.feedback ?? "", "Feedback", 0, 1000));
    case "grade.resubmit":
      return completeSubmission(access, posInt(body.submissionId, "submission"), "resubmit_requested", text(body.reason, "Reason", 3, 1000));

    default:
      throw new AcademyError("Unknown action.");
  }
}

// ---------------------------------------------------------------------------
// closing a submission (graded / sent back)
// ---------------------------------------------------------------------------

async function completeSubmission(
  access: AcademyAccess,
  submissionId: number,
  outcome: "graded" | "resubmit_requested",
  feedback: string
): Promise<Record<string, unknown>> {
  const supa = db();
  const graderId = access.me.discordId;

  const { data: sub } = await supa
    .from("acad_submissions")
    .select(
      "id, session_id, status, exam_title, subject_name, total_marks, nation_id, discord_username, submitted_at, discord_user_id::text, grading_channel_id::text, grading_message_id::text"
    )
    .eq("guild_id", access.guildId)
    .eq("id", submissionId)
    .maybeSingle();
  if (!sub) throw new AcademyError("Submission not found.", 404);
  const s = sub as unknown as {
    id: number;
    session_id: number;
    status: string;
    exam_title: string;
    subject_name: string | null;
    total_marks: number;
    nation_id: number | null;
    discord_username: string | null;
    submitted_at: string;
    discord_user_id: string;
    grading_channel_id: string | null;
    grading_message_id: string | null;
  };
  if (s.status !== "pending") throw new AcademyError("Someone already finished this submission.", 409);

  const [{ data: answersData }, { data: marksData }] = await Promise.all([
    supa.from("acad_answers").select("position, marks, question").eq("session_id", s.session_id).order("position"),
    supa
      .from("acad_answer_marks")
      .select("position, marks_awarded, verdict, feedback, auto")
      .eq("submission_id", submissionId),
  ]);
  const answers = (answersData ?? []) as { position: number; marks: number; question: string }[];
  const marks = (marksData ?? []) as GradeMark[];
  const byPos = new Map(marks.map((m) => [Number(m.position), m]));

  let score: number | null = null;
  if (outcome === "graded") {
    const missing = answers.filter((a) => !byPos.has(Number(a.position))).map((a) => `Q${a.position}`);
    if (missing.length) throw new AcademyError(`Mark every question first. Still unmarked: ${missing.join(", ")}`);
    score = marks.reduce((n, m) => n + Number(m.marks_awarded || 0), 0);
  }

  // Only the first IA to finish wins.
  const { data: won } = await supa
    .from("acad_submissions")
    .update({
      status: outcome,
      graded_by: graderId,
      graded_at: new Date().toISOString(),
      final_score: score,
      feedback: feedback || null,
    })
    .eq("id", submissionId)
    .eq("status", "pending")
    .select("id");
  if (!won || won.length === 0) throw new AcademyError("Someone already finished this submission.", 409);

  const breakdown = answers.map((a) => {
    const m = byPos.get(Number(a.position));
    return {
      position: Number(a.position),
      max: Number(a.marks),
      awarded: m ? Number(m.marks_awarded) : null,
      verdict: m?.verdict ?? null,
      auto: m?.auto ?? null,
      feedback: m?.feedback ?? null,
    };
  });
  const { error: gradeErr } = await supa.from("acad_grades").insert({
    submission_id: submissionId,
    grader_id: graderId,
    outcome,
    score,
    total_marks: Number(s.total_marks),
    feedback: feedback || null,
    breakdown,
  });
  if (gradeErr) console.error("academy: grade history insert failed", submissionId, gradeErr);

  const token = await getDiscordBotToken();
  const ref = makeRef(submissionId);
  let dmOk = false;
  if (token) {
    await updateHeader(token, s, outcome, score, graderId).catch((e) => console.error("academy: header update failed", e));
    dmOk = await dmResult(token, s, answers, byPos, outcome, score, feedback, ref).catch(() => false);
  }
  return { ok: true, ref, dmOk };
}

async function updateHeader(
  token: string,
  s: {
    id: number;
    exam_title: string;
    subject_name: string | null;
    total_marks: number;
    nation_id: number | null;
    discord_username: string | null;
    submitted_at: string;
    discord_user_id: string;
    grading_channel_id: string | null;
    grading_message_id: string | null;
  },
  outcome: string,
  score: number | null,
  graderId: string
) {
  if (!s.grading_channel_id || !s.grading_message_id) return;
  const ref = makeRef(s.id);
  const status =
    outcome === "graded"
      ? `✅ Graded by <@${graderId}> · **${fmtMarks(score ?? 0)} / ${s.total_marks}**`
      : `🔁 Resubmission requested by <@${graderId}>`;
  const epoch = Math.floor(new Date(s.submitted_at).getTime() / 1000) || Math.floor(Date.now() / 1000);
  await fetch(`${API}/channels/${s.grading_channel_id}/messages/${s.grading_message_id}`, {
    method: "PATCH",
    headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      embeds: [
        {
          title: truncate(`📝 ${ref} · ${s.exam_title}`, 250),
          color: outcome === "graded" ? 0x22c55e : 0xef4444,
          fields: [
            { name: "Member", value: `<@${s.discord_user_id}> (${s.discord_username || "?"})\nID \`${s.discord_user_id}\``, inline: true },
            {
              name: "P&W nation",
              value: s.nation_id ? `[${s.nation_id}](https://politicsandwar.com/nation/id=${s.nation_id})` : "Not linked",
              inline: true,
            },
            { name: "Subject", value: s.subject_name || "—", inline: true },
            { name: "Submitted", value: `<t:${epoch}:F>`, inline: true },
            { name: "Total marks", value: String(s.total_marks), inline: true },
            { name: "Reference", value: `\`${ref}\``, inline: true },
            { name: "Status", value: status, inline: false },
          ],
          footer: { text: "Evergreen Academy · IA only" },
        },
      ],
      components: [], // removes the "Open grading panel" button
      allowed_mentions: { parse: [] },
    }),
  });
}

async function dmResult(
  token: string,
  s: { exam_title: string; total_marks: number; discord_user_id: string },
  answers: { position: number; marks: number }[],
  byPos: Map<number, GradeMark>,
  outcome: string,
  score: number | null,
  feedback: string,
  ref: string
): Promise<boolean> {
  let embed: Record<string, unknown>;
  if (outcome === "graded") {
    const lines: string[] = [];
    for (const a of answers) {
      const m = byPos.get(Number(a.position));
      if (!m) continue;
      let line = `${ICON[m.verdict] ?? "•"} **Q${a.position}** ${fmtMarks(Number(m.marks_awarded))}/${fmtMarks(Number(a.marks))}`;
      if (m.feedback) line += ` — ${truncate(m.feedback, 160)}`;
      lines.push(line);
    }
    const desc =
      `Exam: **${s.exam_title}**\nScore: **${fmtMarks(score ?? 0)} / ${s.total_marks}**\n\n` +
      lines.join("\n") +
      (feedback ? `\n\n**IA feedback:** ${truncate(feedback, 800)}` : "") +
      "\n\n*This is the marking of this exam only. Graduation and membership decisions are made by Evergreen government.*";
    embed = { title: `Your result · ${ref}`, description: truncate(desc, 4000), color: 0x22c55e };
  } else {
    embed = {
      title: `Resubmission requested · ${ref}`,
      description:
        `Exam: **${s.exam_title}**\nIA asked you to resubmit.\n\n**Reason:** ${truncate(feedback, 1500)}\n\n` +
        "Start a new attempt from the Academy page on the Evergreen site.",
      color: 0xf59e0b,
    };
  }
  embed.footer = { text: "Graded by IA · Evergreen" };

  const headers = { Authorization: `Bot ${token}`, "Content-Type": "application/json" };
  const ch = await fetch(`${API}/users/@me/channels`, {
    method: "POST",
    headers,
    body: JSON.stringify({ recipient_id: s.discord_user_id }),
  });
  if (!ch.ok) return false;
  const { id } = (await ch.json()) as { id?: string };
  if (!id) return false;
  const msg = await fetch(`${API}/channels/${id}/messages`, {
    method: "POST",
    headers,
    body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }),
  });
  return msg.ok;
}
