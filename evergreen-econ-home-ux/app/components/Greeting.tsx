"use client";

import { useEffect, useState } from "react";

/**
 * Greeting based on the visitor's local timezone (browser clock).
 * Someone in Nigeria at 9am and someone in Canada at 9pm see different phrases.
 */
function phraseForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 21) return "Good evening";
  return "Good night";
}

export default function Greeting() {
  // Start neutral so server HTML and first client paint match (avoids hydration mismatch).
  const [text, setText] = useState("Welcome back");

  useEffect(() => {
    const update = () => {
      const hour = new Date().getHours(); // local timezone of this device
      setText(phraseForHour(hour));
    };
    update();
    // Refresh if they keep the tab open across a boundary (e.g. 11:59 → 12:00).
    const id = window.setInterval(update, 60_000);
    return () => window.clearInterval(id);
  }, []);

  return <p className="text-sm text-[var(--muted)]">{text}</p>;
}
