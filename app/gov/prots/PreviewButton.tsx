"use client";

import { useEffect, useState } from "react";

export default function PreviewButton({ allianceId }: { allianceId: number }) {
  const [owner, setOwner] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    void fetch("/api/owner/prot-preview", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setOwner(!!j.owner))
      .catch(() => {});
  }, []);

  if (!owner) return null;

  async function open() {
    const res = await fetch("/api/owner/prot-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allianceId }),
    });
    if (res.ok) window.location.href = "/prot/gov";
    else setMsg("Could not start the preview");
  }

  return (
    <div className="mt-3">
      <button type="button" className="btn-ghost w-full" onClick={() => void open()}>
        Preview as this prot
      </button>
      {msg && <p className="text-xs">{msg}</p>}
    </div>
  );
}
