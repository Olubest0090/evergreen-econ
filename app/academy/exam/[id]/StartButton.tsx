"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function StartButton({ examId, resume }: { examId: number; resume: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/academy/exams/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examId }),
      });
      const data = (await res.json().catch(() => ({}))) as { sessionId?: number; error?: string };
      if (!res.ok || !data.sessionId) {
        setError(data.error || "Couldn't start the exam.");
        setBusy(false);
        return;
      }
      router.push(`/academy/session/${data.sessionId}`);
    } catch {
      setError("Network problem. Please try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn w-full" onClick={start} disabled={busy}>
        {busy ? "Starting…" : resume ? "Resume exam" : "Begin exam"}
      </button>
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
    </>
  );
}
