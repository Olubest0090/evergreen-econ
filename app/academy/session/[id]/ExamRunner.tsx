"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Row = {
  position: number;
  qtype: "mcq" | "tf" | "short" | "long";
  question: string;
  options: string[] | null;
  marks: number;
  answer: string | null;
};

const LETTERS = "ABCDEFGHIJ";
const SHORT_MAX = 400;
const LONG_MAX = 3500;
const TYPE_LABEL = {
  mcq: "Multiple choice",
  tf: "True / False",
  short: "Short answer",
  long: "Written answer",
} as const;

type Mode = "question" | "review" | "confirm-submit" | "confirm-discard" | "done" | "discarded";

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

function shownAnswer(r: Row): string {
  if (!r.answer) return "";
  if (r.qtype === "tf") return r.answer === "true" ? "True" : "False";
  if (r.qtype === "mcq") {
    const i = LETTERS.indexOf(r.answer);
    return i >= 0 && r.options?.[i] ? `${r.answer}) ${r.options[i]}` : r.answer;
  }
  return r.answer;
}

function TextAnswer({
  row,
  busy,
  onSave,
}: {
  row: Row;
  busy: boolean;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(row.answer ?? "");
  const long = row.qtype === "long";
  const max = long ? LONG_MAX : SHORT_MAX;
  return (
    <div className="space-y-2">
      {long ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={max}
          rows={8}
          className="w-full rounded-xl border border-[var(--border)] bg-black/25 p-3 text-sm"
          placeholder="Type your answer here"
        />
      ) : (
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={max}
          className="w-full rounded-xl border border-[var(--border)] bg-black/25 p-3 text-sm"
          placeholder="Type your answer here"
        />
      )}
      <div className="flex items-center justify-between text-[10.5px] text-[var(--muted)]">
        <span>
          {draft.length}/{max}
        </span>
        <span>Skipping without saving discards what you typed here</span>
      </div>
      <button
        type="button"
        className="btn w-full"
        disabled={busy || !draft.trim()}
        onClick={() => onSave(draft.trim())}
      >
        Save &amp; next
      </button>
    </div>
  );
}

export default function ExamRunner({
  sessionId,
  initialRows,
  startIndex,
}: {
  sessionId: number;
  initialRows: Row[];
  startIndex: number;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(initialRows);
  const [idx, setIdx] = useState(startIndex);
  const [mode, setMode] = useState<Mode>("question");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ ref: string; delivered: boolean } | null>(null);

  const total = rows.length;
  const row = rows[idx - 1];
  const answered = rows.filter((r) => (r.answer ?? "").trim()).length;
  const allAnswered = answered === total;

  function go(i: number) {
    setError(null);
    setIdx(Math.max(1, Math.min(i, total)));
    setMode("question");
  }

  async function save(position: number, value: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const nextIdx = position < total ? position + 1 : position;
    try {
      const { ok, data } = await post(`/api/academy/sessions/${sessionId}/answer`, {
        position,
        answer: value,
        next: nextIdx,
      });
      if (!ok) {
        setError(String(data.error || "Couldn't save your answer."));
        return;
      }
      setRows((prev) => prev.map((r) => (r.position === position ? { ...r, answer: value } : r)));
      if (position < total) go(position + 1);
      else setMode("review");
    } catch {
      setError("Network problem. Your answer was not saved: try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await post(`/api/academy/sessions/${sessionId}/submit`, {});
      if (!ok) {
        setError(String(data.error || "Couldn't submit."));
        setMode("review");
        return;
      }
      setResult({ ref: String(data.ref), delivered: !!data.delivered });
      setMode("done");
    } catch {
      setError("Network problem. Nothing was submitted: try again.");
      setMode("review");
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await post(`/api/academy/sessions/${sessionId}/discard`, {});
      if (!ok) {
        setError(String(data.error || "Couldn't discard."));
        setMode("review");
        return;
      }
      setMode("discarded");
    } catch {
      setError("Network problem. Please try again.");
      setMode("review");
    } finally {
      setBusy(false);
    }
  }

  const errorBox = error && <p className="text-sm text-[var(--danger)]">{error}</p>;

  if (mode === "done" && result) {
    return (
      <section className="card space-y-3">
        <h2 className="text-lg font-bold">✅ Exam submitted</h2>
        <p className="text-sm">
          Reference: <b>{result.ref}</b>
        </p>
        <p className="text-sm text-[var(--muted)]">
          {result.delivered
            ? "IA has received it and will grade it by hand. You'll get your result by DM."
            : "It's saved, but it couldn't be posted to the IA channel just now. IA can re-send it."}
        </p>
        <button type="button" className="btn w-full" onClick={() => router.push("/academy")}>
          Back to Academy
        </button>
      </section>
    );
  }

  if (mode === "discarded") {
    return (
      <section className="card space-y-3">
        <h2 className="text-lg font-bold">Attempt discarded</h2>
        <p className="text-sm text-[var(--muted)]">You can start again any time from the Academy page.</p>
        <button type="button" className="btn w-full" onClick={() => router.push("/academy")}>
          Back to Academy
        </button>
      </section>
    );
  }

  if (mode === "confirm-submit" || mode === "confirm-discard") {
    const sub = mode === "confirm-submit";
    return (
      <section className="card space-y-3">
        <h2 className="text-lg font-bold">{sub ? "Submit this exam?" : "Discard this attempt?"}</h2>
        <p className="text-sm text-[var(--muted)]">
          {sub
            ? "Once submitted your answers are locked and sent to IA for grading. You can't change them afterwards."
            : "Your saved answers for this attempt will be thrown away. You can start again later."}
        </p>
        {errorBox}
        <button type="button" className="btn w-full" disabled={busy} onClick={sub ? submit : discard}>
          {busy ? "Working…" : sub ? "Yes, submit" : "Yes, discard"}
        </button>
        <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => setMode("review")}>
          Go back
        </button>
      </section>
    );
  }

  if (mode === "review") {
    return (
      <section className="card space-y-3">
        <h2 className="text-lg font-bold">Review your answers</h2>
        <p className="text-xs text-[var(--muted)]">
          {answered}/{total} answered. Tap a question to change it.
        </p>
        <ul className="space-y-2">
          {rows.map((r) => {
            const has = !!(r.answer ?? "").trim();
            return (
              <li key={r.position}>
                <button
                  type="button"
                  onClick={() => go(r.position)}
                  className="w-full rounded-xl bg-black/25 p-2.5 text-left"
                >
                  <div className="text-sm font-semibold">
                    {has ? "✅" : "⚠️"} Q{r.position}{" "}
                    <span className="font-normal">{r.question.length > 70 ? r.question.slice(0, 69) + "…" : r.question}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--muted)]">
                    {has
                      ? (() => {
                          const t = shownAnswer(r).replace(/\n/g, " ");
                          return t.length > 90 ? t.slice(0, 89) + "…" : t;
                        })()
                      : "not answered"}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
        {errorBox}
        <button type="button" className="btn w-full" disabled={!allAnswered || busy} onClick={() => setMode("confirm-submit")}>
          Submit exam
        </button>
        {!allAnswered && (
          <p className="text-xs text-[var(--muted)]">Answer every question to unlock submit.</p>
        )}
        <button type="button" className="btn-ghost w-full" onClick={() => go(1)}>
          Back to questions
        </button>
        <button type="button" className="btn-ghost w-full" onClick={() => setMode("confirm-discard")}>
          Discard attempt
        </button>
      </section>
    );
  }

  // question view
  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between text-xs text-[var(--muted)]">
        <span>
          Question {idx} of {total} · {row.marks} mark(s)
        </span>
        <span>{TYPE_LABEL[row.qtype]}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/30">
        <div className="h-full bg-[var(--accent)]" style={{ width: `${(answered / total) * 100}%` }} />
      </div>
      <p className="whitespace-pre-wrap text-[15px] font-semibold">{row.question}</p>

      {row.qtype === "mcq" && (
        <div className="space-y-2">
          {(row.options ?? []).map((o, i) => {
            const on = row.answer === LETTERS[i];
            return (
              <button
                key={i}
                type="button"
                disabled={busy}
                onClick={() => save(row.position, LETTERS[i])}
                className={`w-full rounded-xl border px-3 py-2.5 text-left text-sm ${
                  on ? "border-[var(--accent)] bg-[rgba(52,211,153,0.12)]" : "border-[var(--border)] bg-black/25"
                }`}
              >
                <b>{LETTERS[i]})</b> {o}
              </button>
            );
          })}
        </div>
      )}

      {row.qtype === "tf" && (
        <div className="grid grid-cols-2 gap-2">
          {[
            ["true", "True"],
            ["false", "False"],
          ].map(([v, label]) => (
            <button
              key={v}
              type="button"
              disabled={busy}
              onClick={() => save(row.position, v)}
              className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${
                row.answer === v ? "border-[var(--accent)] bg-[rgba(52,211,153,0.12)]" : "border-[var(--border)] bg-black/25"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {(row.qtype === "short" || row.qtype === "long") && (
        <TextAnswer key={row.position} row={row} busy={busy} onSave={(v) => save(row.position, v)} />
      )}

      {errorBox}

      <div className="grid grid-cols-3 gap-2">
        <button type="button" className="btn-ghost" disabled={idx <= 1 || busy} onClick={() => go(idx - 1)}>
          ◀ Back
        </button>
        <button type="button" className="btn-ghost" disabled={idx >= total || busy} onClick={() => go(idx + 1)}>
          Next ▶
        </button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => setMode("review")}>
          Review
        </button>
      </div>
    </section>
  );
}
