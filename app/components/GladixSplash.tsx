"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";

/** Total time visible before auto-dismiss (ms) */
const DISPLAY_MS = 6500;
/** Fade-out duration (ms) — keep in sync with CSS */
const FADE_MS = 800;

/**
 * Full-screen sponsor intro on every visit.
 * Tap / click anywhere to skip.
 */
export default function GladixSplash() {
  const [phase, setPhase] = useState<"show" | "out" | "gone">("show");

  const dismiss = useCallback(() => {
    setPhase((p) => (p === "show" ? "out" : p));
  }, []);

  useEffect(() => {
    const t1 = window.setTimeout(() => setPhase("out"), DISPLAY_MS);
    return () => window.clearTimeout(t1);
  }, []);

  useEffect(() => {
    if (phase !== "out") return;
    const t2 = window.setTimeout(() => setPhase("gone"), FADE_MS);
    return () => window.clearTimeout(t2);
  }, [phase]);

  if (phase === "gone") return null;

  return (
    <div
      role="dialog"
      aria-label="Sponsor intro"
      onClick={dismiss}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " " || e.key === "Escape") dismiss();
      }}
      tabIndex={0}
      className={`gladix-splash${phase === "out" ? " gladix-splash--out" : ""}`}
    >
      <div className="gladix-splash__inner">
        <div className="gladix-splash__logo-wrap">
          <Image
            src="/gladix-logo.png"
            alt="Gladix Technologies"
            width={720}
            height={240}
            priority
            className="gladix-splash__logo"
          />
        </div>

        <p className="gladix-splash__tag">Proudly sponsored by</p>
        <p className="gladix-splash__name">Gladix Technologies</p>

        <div className="gladix-splash__marquee" aria-hidden="true">
          <div className="gladix-splash__marquee-track">
            <span>Building Technology · Empowering Possibilities · Shaping the Future · </span>
            <span>Building Technology · Empowering Possibilities · Shaping the Future · </span>
          </div>
        </div>

        <p className="gladix-splash__hint">Tap to continue</p>
      </div>
    </div>
  );
}
