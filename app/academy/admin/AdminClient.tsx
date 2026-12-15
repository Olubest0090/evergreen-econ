"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  ExamRow,
  MaterialRow,
  QuestionRow,
  SubjectRow,
  SubmissionRow,
} from "@/lib/academyAdmin";

type Data = {
  subjects: SubjectRow[];
  materials: MaterialRow[];
  questions: QuestionRow[];
  exams: ExamRow[];
  submissions: SubmissionRow[];
};

const INPUT = "w-full rounded-xl border border-[var(--border)] bg-black/25 p-2.5 text-sm";
const QTYPE_LABEL = { mcq: "Multiple choice", tf: "True / False", short: "Short answer", long: "Written answer" } as const;
const DOC_ICON = { official: "🟢", mechanics: "🔵", community: "🟠" } as const;

type Msg = { ok: boolean; text: string } | null;

function useAct() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  async function act(body: Record<string, unknown>, okText = "Saved."): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/academy/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsg({ ok: false, text: data.error || "Something went wrong." });
        return false;
      }
      setMsg({ ok: true, text: okText });
      router.refresh();
      return true;
    } catch {
      setMsg({ ok: false, text: "Network problem. Please try again." });
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { act, busy, msg };
}

function MsgLine({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <p className={`text-sm ${msg.ok ? "text-[var(--accent)]" : "text-[var(--danger)]"}`}>{msg.text}</p>;
}

function SubjectSelect({
  subjects,
  value,
  onChange,
}: {
  subjects: SubjectRow[];
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <select className={INPUT} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {subjects.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
          {s.active ? "" : " (hidden)"}
        </option>
      ))}
    </select>
  );
}

// ---------------------------------------------------------------------------

function SubjectsTab({ subjects }: { subjects: SubjectRow[] }) {
  const { act, busy, msg } = useAct();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  return (
    <>
      <section className="card space-y-2">
        <h2 className="text-sm font-semibold text-[var(--muted)]">Add subject</h2>
        <input className={INPUT} placeholder="Name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <input className={INPUT} placeholder="One line about it (optional)" value={desc} maxLength={200} onChange={(e) => setDesc(e.target.value)} />
        <button
          type="button"
          className="btn w-full"
          disabled={busy || name.trim().length < 2}
          onClick={async () => {
            if (await act({ action: "subject.add", name, description: desc }, "Subject added.")) {
              setName("");
              setDesc("");
            }
          }}
        >
          Add subject
        </button>
        <MsgLine msg={msg} />
      </section>
      <section className="card space-y-2">
        {subjects.length === 0 && <p className="text-sm text-[var(--muted)]">No subjects yet.</p>}
        {subjects.map((s) => (
          <div key={s.id} className="flex items-center gap-2 rounded-xl bg-black/25 p-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{s.name}</div>
              {s.description && <div className="truncate text-xs text-[var(--muted)]">{s.description}</div>}
            </div>
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={() => act({ action: "subject.toggle", id: s.id, active: !s.active }, s.active ? "Hidden." : "Shown.")}
            >
              {s.active ? "Hide" : "Show"}
            </button>
          </div>
        ))}
      </section>
    </>
  );
}

function MaterialsTab({ subjects, materials }: { subjects: SubjectRow[]; materials: MaterialRow[] }) {
  const { act, busy, msg } = useAct();
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? 0);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [docType, setDocType] = useState<"official" | "mechanics" | "community">("official");
  const [keywords, setKeywords] = useState("");
  const subjectName = (id: number) => subjects.find((s) => s.id === id)?.name ?? "?";
  return (
    <>
      <section className="card space-y-2">
        <h2 className="text-sm font-semibold text-[var(--muted)]">Add an approved link</h2>
        {subjects.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Add a subject first.</p>
        ) : (
          <>
            <SubjectSelect subjects={subjects} value={subjectId} onChange={setSubjectId} />
            <input className={INPUT} placeholder="Title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
            <input className={INPUT} placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
            <select className={INPUT} value={docType} onChange={(e) => setDocType(e.target.value as typeof docType)}>
              <option value="official">🟢 Official Evergreen document</option>
              <option value="mechanics">🔵 General P&amp;W mechanics</option>
              <option value="community">🟠 Community strategy (not policy)</option>
            </select>
            <input className={INPUT} placeholder="Extra search words (optional)" value={keywords} maxLength={300} onChange={(e) => setKeywords(e.target.value)} />
            <button
              type="button"
              className="btn w-full"
              disabled={busy || !title.trim() || !url.trim()}
              onClick={async () => {
                if (await act({ action: "material.add", subjectId, title, url, docType, keywords }, "Material added.")) {
                  setTitle("");
                  setUrl("");
                  setKeywords("");
                }
              }}
            >
              Add material
            </button>
            <p className="text-[10.5px] text-[var(--muted)]">
              Also post the same link in the AI knowledge channel so the tutor can read it.
            </p>
          </>
        )}
        <MsgLine msg={msg} />
      </section>
      <section className="card space-y-2">
        {materials.length === 0 && <p className="text-sm text-[var(--muted)]">No materials yet.</p>}
        {materials.map((m) => (
          <div key={m.id} className="flex items-center gap-2 rounded-xl bg-black/25 p-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">
                {DOC_ICON[m.doc_type]} {m.title}
              </div>
              <div className="truncate text-xs text-[var(--muted)]">{subjectName(m.subject_id)}</div>
            </div>
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={() => act({ action: "material.toggle", id: m.id, active: !m.active }, m.active ? "Hidden." : "Shown.")}
            >
              {m.active ? "Hide" : "Show"}
            </button>
          </div>
        ))}
      </section>
    </>
  );
}

function QuestionsTab({ subjects, questions }: { subjects: SubjectRow[]; questions: QuestionRow[] }) {
  const { act, busy, msg } = useAct();
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? 0);
  const [qtype, setQtype] = useState<keyof typeof QTYPE_LABEL>("long");
  const [marks, setMarks] = useState("1");
  const [difficulty, setDifficulty] = useState("medium");
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState("");
  const [correct, setCorrect] = useState("");
  const [guidance, setGuidance] = useState("");
  const [source, setSource] = useState("");
  const subjectName = (id: number) => subjects.find((s) => s.id === id)?.name ?? "?";
  return (
    <>
      <section className="card space-y-2">
        <h2 className="text-sm font-semibold text-[var(--muted)]">Add a question</h2>
        {subjects.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Add a subject first.</p>
        ) : (
          <>
            <SubjectSelect subjects={subjects} value={subjectId} onChange={setSubjectId} />
            <div className="grid grid-cols-3 gap-2">
              <select className={INPUT} value={qtype} onChange={(e) => setQtype(e.target.value as typeof qtype)}>
                {Object.entries(QTYPE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input className={INPUT} type="number" min={1} max={100} value={marks} onChange={(e) => setMarks(e.target.value)} aria-label="Marks" />
              <select className={INPUT} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <textarea className={INPUT} rows={3} placeholder="Question" value={question} maxLength={1500} onChange={(e) => setQuestion(e.target.value)} />
            {qtype === "mcq" && (
              <textarea className={INPUT} rows={4} placeholder={"Options, one per line (2 to 10)"} value={options} onChange={(e) => setOptions(e.target.value)} />
            )}
            {qtype === "mcq" && (
              <input className={INPUT} placeholder="Correct option letter (A, B, C…)" value={correct} maxLength={1} onChange={(e) => setCorrect(e.target.value)} />
            )}
            {qtype === "tf" && (
              <select className={INPUT} value={correct} onChange={(e) => setCorrect(e.target.value)}>
                <option value="">Correct answer…</option>
                <option value="true">True</option>
                <option value="false">False</option>
              </select>
            )}
            <textarea className={INPUT} rows={3} placeholder="Marking guidance / expected answer (IA only)" value={guidance} maxLength={1000} onChange={(e) => setGuidance(e.target.value)} />
            <input className={INPUT} placeholder="Where the answer comes from (optional)" value={source} maxLength={200} onChange={(e) => setSource(e.target.value)} />
            <button
              type="button"
              className="btn w-full"
              disabled={busy || question.trim().length < 3}
              onClick={async () => {
                if (
                  await act(
                    { action: "question.add", subjectId, qtype, marks: Number(marks), difficulty, question, options, correct, guidance, source },
                    "Question saved."
                  )
                ) {
                  setQuestion("");
                  setOptions("");
                  setCorrect("");
                  setGuidance("");
                  setSource("");
                }
              }}
            >
              Save question
            </button>
          </>
        )}
        <MsgLine msg={msg} />
      </section>
      <section className="card space-y-2">
        {questions.length === 0 && <p className="text-sm text-[var(--muted)]">No questions yet.</p>}
        {questions.map((q) => (
          <div key={q.id} className="flex items-center gap-2 rounded-xl bg-black/25 p-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-sm">{q.question.length > 90 ? q.question.slice(0, 89) + "…" : q.question}</div>
              <div className="text-xs text-[var(--muted)]">
                #{q.id} · {QTYPE_LABEL[q.qtype]} · {q.marks}m · {subjectName(q.subject_id)}
              </div>
            </div>
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={() => act({ action: "question.toggle", id: q.id, active: !q.active }, q.active ? "Turned off." : "Turned on.")}
            >
              {q.active ? "Off" : "On"}
            </button>
          </div>
        ))}
      </section>
    </>
  );
}

function ExamCard({ exam, questions, subjectName }: { exam: ExamRow; questions: QuestionRow[]; subjectName: string }) {
  const { act, busy, msg } = useAct();
  const [pick, setPick] = useState(0);
  const inExam = exam.questionIds.map((id) => questions.find((q) => q.id === id)).filter(Boolean) as QuestionRow[];
  const available = questions.filter((q) => q.active && !exam.questionIds.includes(q.id));
  return (
    <details className="rounded-xl bg-black/25 p-3">
      <summary className="cursor-pointer text-sm font-semibold">
        {exam.active ? "🟢" : "⚫"} {exam.title}{" "}
        <span className="font-normal text-[var(--muted)]">· {exam.questionIds.length} question(s)</span>
      </summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs text-[var(--muted)]">
          {subjectName} · {exam.allow_retake ? "retakes allowed" : "no retakes"} · {exam.active ? "open to members" : "hidden"}
        </p>
        {inExam.map((q, i) => (
          <div key={q.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm">
              {i + 1}. {q.question}
            </span>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => act({ action: "exam.removeQuestion", examId: exam.id, questionId: q.id }, "Removed.")}>
              Remove
            </button>
          </div>
        ))}
        <div className="flex gap-2">
          <select className={INPUT} value={pick} onChange={(e) => setPick(Number(e.target.value))}>
            <option value={0}>Add a question…</option>
            {available.map((q) => (
              <option key={q.id} value={q.id}>
                #{q.id} {q.question.slice(0, 60)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-ghost"
            disabled={busy || !pick}
            onClick={async () => {
              if (await act({ action: "exam.addQuestion", examId: exam.id, questionId: pick }, "Added.")) setPick(0);
            }}
          >
            Add
          </button>
        </div>
        <button
          type="button"
          className="btn w-full"
          disabled={busy}
          onClick={() => act({ action: "exam.toggle", examId: exam.id, active: !exam.active }, exam.active ? "Exam hidden." : "Exam is open.")}
        >
          {exam.active ? "Hide from members" : "Open to members"}
        </button>
        <MsgLine msg={msg} />
      </div>
    </details>
  );
}

function ExamsTab({ subjects, questions, exams }: { subjects: SubjectRow[]; questions: QuestionRow[]; exams: ExamRow[] }) {
  const { act, busy, msg } = useAct();
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? 0);
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [allowRetake, setAllowRetake] = useState(false);
  return (
    <>
      <section className="card space-y-2">
        <h2 className="text-sm font-semibold text-[var(--muted)]">Create an exam (starts hidden)</h2>
        {subjects.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Add a subject first.</p>
        ) : (
          <>
            <input className={INPUT} placeholder="Exam title" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
            <SubjectSelect subjects={subjects} value={subjectId} onChange={setSubjectId} />
            <textarea className={INPUT} rows={3} placeholder="Instructions shown before the exam (optional)" value={instructions} maxLength={1500} onChange={(e) => setInstructions(e.target.value)} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={allowRetake} onChange={(e) => setAllowRetake(e.target.checked)} />
              Allow retakes after grading
            </label>
            <button
              type="button"
              className="btn w-full"
              disabled={busy || title.trim().length < 3}
              onClick={async () => {
                if (await act({ action: "exam.create", title, subjectId, instructions, allowRetake }, "Exam created (hidden).")) {
                  setTitle("");
                  setInstructions("");
                  setAllowRetake(false);
                }
              }}
            >
              Create exam
            </button>
          </>
        )}
        <MsgLine msg={msg} />
      </section>
      <section className="card space-y-2">
        {exams.length === 0 && <p className="text-sm text-[var(--muted)]">No exams yet.</p>}
        {exams.map((e) => (
          <ExamCard key={e.id} exam={e} questions={questions} subjectName={subjects.find((s) => s.id === e.subject_id)?.name ?? "?"} />
        ))}
      </section>
    </>
  );
}

const STATUS_LABEL = { pending: "⏳ Waiting", graded: "✅ Graded", resubmit_requested: "🔁 Sent back" } as const;

function GradingTab({ submissions }: { submissions: SubmissionRow[] }) {
  const [filter, setFilter] = useState<"pending" | "graded" | "resubmit_requested" | "all">("pending");
  const shown = submissions.filter((s) => filter === "all" || s.status === filter);
  return (
    <section className="card space-y-2">
      <div className="grid grid-cols-4 gap-1.5">
        {(["pending", "graded", "resubmit_requested", "all"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-lg px-1 py-1.5 text-[11px] ${filter === f ? "bg-[rgba(52,211,153,0.15)] font-semibold text-[var(--accent)]" : "bg-black/25"}`}
          >
            {f === "pending" ? "Waiting" : f === "graded" ? "Graded" : f === "all" ? "All" : "Sent back"}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="text-sm text-[var(--muted)]">Nothing here.</p>}
      {shown.map((s) => (
        <Link key={s.id} href={`/academy/admin/grade/${s.id}`} className="block rounded-xl bg-black/25 p-2.5">
          <div className="text-sm font-semibold">
            ACA-{String(s.id).padStart(5, "0")} · {s.exam_title}
          </div>
          <div className="text-xs text-[var(--muted)]">
            {s.discord_username || "?"} · {STATUS_LABEL[s.status]}
            {s.status === "graded" && s.final_score !== null ? ` · ${s.final_score}/${s.total_marks}` : ""}
          </div>
        </Link>
      ))}
    </section>
  );
}

export default function AdminClient({ tab, data }: { tab: string; data: Data }) {
  if (tab === "materials") return <MaterialsTab subjects={data.subjects} materials={data.materials} />;
  if (tab === "questions") return <QuestionsTab subjects={data.subjects} questions={data.questions} />;
  if (tab === "exams") return <ExamsTab subjects={data.subjects} questions={data.questions} exams={data.exams} />;
  if (tab === "grading") return <GradingTab submissions={data.submissions} />;
  return <SubjectsTab subjects={data.subjects} />;
}
