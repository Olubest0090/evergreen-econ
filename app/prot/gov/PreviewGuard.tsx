"use client";

import { useEffect } from "react";

const ACTION = /^(send|approve|pay|deny|save|post|record|mark|submit|replace|remove|test|show available|preview)\b/i;

export default function PreviewGuard({ name }: { name: string }) {
  // Greys out action buttons. The server refuses the actions either way.
  useEffect(() => {
    const lock = () => {
      document.querySelectorAll("button").forEach((b) => {
        if (!b.disabled && ACTION.test((b.textContent || "").trim())) {
          b.disabled = true;
          b.style.opacity = "0.4";
        }
      });
    };
    const block = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    lock();
    const watch = new MutationObserver(lock);
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    document.addEventListener("submit", block, true);
    return () => {
      watch.disconnect();
      document.removeEventListener("submit", block, true);
    };
  }, []);

  async function exit() {
    await fetch("/api/owner/prot-preview", { method: "DELETE" });
    window.location.href = "/gov/prots";
  }

  return (
    <div className="mx-auto max-w-lg px-3 pt-3">
      <div className="card flex items-center justify-between gap-2 !p-3 text-xs">
        <span className="font-semibold">Preview: {name} (read only)</span>
        <button type="button" className="btn-ghost text-xs" onClick={() => void exit()}>
          Exit preview
        </button>
      </div>
    </div>
  );
}
