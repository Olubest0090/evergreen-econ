"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { GradeAnswer, GradeMark } from "@/lib/academyAdmin";

const INPUT = "w-full rounded-xl border border-[var(--border)] bg-black/25 p-2.5 text-sm";
const LETTERS = "ABCDEFGHIJ";

type Local = { marks: string; feedback: string; saved: boolean; auto: boolean };

function shown(a: GradeAnswer, code: string | null): string {
  if (!code) return "";
  if (a.qtype === "tf") return code === "true" ? "True" : "False";
  if (a.qtype === "mcq") {
    const i = LETTERS.indexOf(code);
    return i >= 0 && a.options?.[i] ? `${code}) ${a.options[i]}` : code;
  }
  return code;
}

export default function GradeClient({
  submissionId,
  totalMarks,
  answers,
  initialMarks,
}: {
  submissionId: number;
  totalMarks: number;
  answers: GradeAnswer[];
  initialMarks: GradeMark[];
}) {
  const router = useRouter();
  const [local, setLocal] = useState<Record<number, Local>>(() => {
    const o: Record<number, Local> = {};
    for (const a of answers) {
      const m = initialMarks.find((x) => Number(x.position) === a.position);
      o[a.position] = {
        marks: m ? String(m.marks_awarded) : "",
        feedback: m?.feedback ?? "",
        saved: !!m,
        auto: !!m?.auto,
      };
    }
    return o;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overall, setOverall] = useState("");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState<null | "finish" | "resubmit">(null);

  const markedCount = answers.filter((a) => local[a.position]?.saved).length;
  const allMarked = markedCount === answers.length;
  const awarded = answers.reduce((n, a) => {
    const l = local[a.position];
    return n + (l?.saved ? Number(l.marks) || 0 : 0);
  }, 0);

  async function call(body: Record<string, unknown>): Promise<{ ok: boolean; data: Record<string, unknown> }> {
    const res = await fetch("/api/academy/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, data };
  }

  function patch(pos: number, p: Partial<Local>) {
    setLocal((prev) => ({ ...prev, [pos]: { ...prev[pos], ...p } }));
  }

  async function saveMark(a: GradeAnswer, value: number) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const l = local[a.position];
      const { ok, data } = await call({
        action: "grade.mark",
        submissionId,
        position: a.position,
        marks: value,
        feedback: l.feedback,
      });
      if (!ok) {
        setError(String(data.error || "Couldn't save the mark."));
        return;
      }
      patch(a.position, { marks: String(value), saved: true, auto: false });
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function finish(kind: "finish" | "resubmit") {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await call(
        kind === "finish"
          ? { action: "grade.finish", submissionId, feedback: overall }
          : { action: "grade.resubmit", submissionId, reason }
      );
      if (!ok) {
        setError(String(data.error || "Couldn't finish."));
        setConfirm(null);
        return;
      }
      router.push("/academy/admin?tab=grading");
      router.refresh();
    } catch {
      setError("Network problem. Please try again.");
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card">
        <p className="text-sm">
          Marked so far: <b>{awarded}</b> / {totalMarks} · {markedCount}/{answers.length} questions marked
        </p>
        <p className="mt-1 text-[10.5px] text-[var(--muted)]">
          Marks marked “auto” are only suggestions for multiple choice and true/false. Save a mark to confirm it.
        </p>
      </section>

      {answers.map((a) => {
        const l = local[a.position];
        const isChoice = a.qtype === "mcq" || a.qtype === "tf";
        return (
          <section key={a.position} className="card space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--muted)]">
              <span>
                Q{a.position} · {a.marks} mark(s)
              </span>
              <span>{l.saved ? (l.auto ? "🤖 auto suggestion" : "✅ marked") : "⬜ not marked"}</span>
            </div>
            <p className="whitespace-pre-wrap text-sm font-semibold">{a.question}</p>
            {a.qtype === "mcq" && (
              <ul className="text-xs text-[var(--muted)]">
                {(a.options ?? []).map((o, i) => (
                  <li key={i}>
                    {LETTERS[i]}) {o}
                  </li>
                ))}
              </ul>
            )}
            <div className="rounded-xl bg-black/25 p-2.5">
              <div className="text-[10.5px] text-[var(--muted)]">Answer</div>
              <p className="whitespace-pre-wrap text-sm">
                {isChoice ? shown(a, a.answer) : a.answer || "(no answer)"}
              </p>
            </div>
            {isChoice && a.correct_answer && (
              <p className="text-xs">
                <b>Key:</b> {shown(a, a.correct_answer)}
              </p>
            )}
            {a.guidance && (
              <p className="text-xs text-[var(--muted)]">
                <b>Guidance:</b> {a.guidance}
              </p>
            )}
            <div className="flex items-center gap-2">
              <input
                className={INPUT}
                type="number"
                min={0}
                max={a.marks}
                step="0.25"
                value={l.marks}
                placeholder={`0 to ${a.marks}`}
                onChange={(e) => patch(a.position, { marks: e.target.value, saved: false })}
                aria-label={`Marks for question ${a.position}`}
              />
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => saveMark(a, a.marks)}>
                Full
              </button>
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => saveMark(a, 0)}>
                Zero
              </button>
            </div>
            <input
              className={INPUT}
              placeholder="Feedback for the member (optional)"
              value={l.feedback}
              maxLength={500}
              onChange={(e) => patch(a.position, { feedback: e.target.value, saved: false })}
            />
            <button
              type="button"
              className="btn w-full"
              disabled={busy || l.marks === "" || !Number.isFinite(Number(l.marks))}
              onClick={() => saveMark(a, Number(l.marks))}
            >
              Save mark
            </button>
          </section>
        );
      })}

      <section className="card space-y-2">
        {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
        {confirm === null && (
          <>
            <textarea
              className={INPUT}
              rows={3}
              placeholder="Overall feedback (optional)"
              value={overall}
              maxLength={1000}
              onChange={(e) => setOverall(e.target.value)}
            />
            <button type="button" className="btn w-full" disabled={busy || !allMarked} onClick={() => setConfirm("finish")}>
              Finish grading
            </button>
            {!allMarked && <p className="text-xs text-[var(--muted)]">Mark and save every question to finish.</p>}
            <textarea
              className={INPUT}
              rows={2}
              placeholder="Or: what should the member fix? (resubmission)"
              value={reason}
              maxLength={1000}
              onChange={(e) => setReason(e.target.value)}
            />
            <button type="button" className="btn-ghost w-full" disabled={busy || reason.trim().length < 3} onClick={() => setConfirm("resubmit")}>
              Request resubmission
            </button>
          </>
        )}
        {confirm !== null && (
          <>
            <p className="text-sm">
              {confirm === "finish"
                ? `Send the result (${awarded}/${totalMarks}) to the member by DM and close this submission?`
                : "Send this back to the member and close this submission?"}
            </p>
            <button type="button" className="btn w-full" disabled={busy} onClick={() => finish(confirm)}>
              {busy ? "Working…" : "Yes, confirm"}
            </button>
            <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => setConfirm(null)}>
              Go back
            </button>
          </>
        )}
      </section>
    </>
  );
}
