"use client";

import { useState } from "react";

type Source = { title: string; url: string | null; docType: "official" | "mechanics" | "community" | null };

const ICON = { official: "🟢", mechanics: "🔵", community: "🟠" } as const;

function safe(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url.trim()) ? url.trim() : null;
}

export default function AskTutor() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<{ text: string; sources: Source[] } | null>(null);

  async function ask() {
    if (busy || q.trim().length < 3) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/academy/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; text?: string; sources?: Source[] };
      if (!res.ok || !data.text) {
        setError(data.error || "Couldn't get an answer.");
        return;
      }
      setAnswer({ text: data.text, sources: data.sources ?? [] });
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <textarea
        value={q}
        onChange={(e) => setQ(e.target.value)}
        maxLength={400}
        rows={3}
        placeholder="e.g. What does MMR mean?"
        className="w-full rounded-xl border border-[var(--border)] bg-black/25 p-3 text-sm"
      />
      <button type="button" className="btn w-full" disabled={busy || q.trim().length < 3} onClick={ask}>
        {busy ? "Thinking…" : "Ask the tutor"}
      </button>
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      {answer && (
        <div className="space-y-2 rounded-xl bg-black/25 p-3">
          <p className="whitespace-pre-wrap text-sm">{answer.text}</p>
          {answer.sources.length > 0 && (
            <ul className="space-y-1 text-xs">
              {answer.sources.map((s, i) => {
                const href = safe(s.url);
                return (
                  <li key={i}>
                    {s.docType ? ICON[s.docType] : "⚪"}{" "}
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
                        {s.title}
                      </a>
                    ) : (
                      s.title
                    )}
                    {!s.docType && <span className="text-[var(--muted)]"> (not marked approved)</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      <p className="text-[10.5px] text-[var(--muted)]">Only 🟢 official documents are Evergreen policy.</p>
    </div>
  );
}
