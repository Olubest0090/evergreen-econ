"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const icons: Record<string, React.ReactNode> = {
  Home: <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />,
  Bank: (
    <>
      <path d="M3 9h18L12 3 3 9Z" />
      <path d="M4 10h16M5 10v9m4-9v9m6-9v9m4-9v9M3 20h18" />
    </>
  ),
  Requests: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 8h6m-6 4h6m-6 4h4" />
    </>
  ),
  Gov: (
    <>
      <path d="M12 3 4 6v5c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  History: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  "Log out": (
    <>
      <path d="M10 17l5-5-5-5m5 5H3" />
      <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
    </>
  ),
};

function Icon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {icons[name]}
    </svg>
  );
}

export default function TopMenu({
  staff,
  restricted = false,
}: {
  staff: boolean;
  restricted?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  // Close on route change
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Lock body scroll while open
  useEffect(() => {
    if (open) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const items: { href: string; label: string; show: boolean }[] = [
    { href: "/", label: "Home", show: true },
    { href: "/bank", label: "Bank", show: true },
    { href: "/requests", label: "Requests", show: !restricted },
    { href: "/gov", label: "Gov", show: staff },
    { href: "/history", label: "History", show: true },
  ];

  async function logout() {
    setOpen(false);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      {/* Fancy menu button — top right */}
      <button
        type="button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative z-50 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[rgba(15,33,25,0.9)] shadow-[0_8px_24px_-12px_rgba(0,0,0,0.8)] backdrop-blur-md transition-all duration-300 hover:border-[var(--accent)] hover:shadow-[0_0_20px_-6px_rgba(52,211,153,0.5)] active:scale-95"
      >
        <span className="relative flex h-4 w-5 flex-col justify-between">
          <span
            className={`block h-[2px] w-full origin-center rounded-full bg-[var(--accent)] transition-all duration-300 ${
              open ? "translate-y-[7px] rotate-45" : ""
            }`}
          />
          <span
            className={`block h-[2px] w-full rounded-full bg-[var(--text)] transition-all duration-300 ${
              open ? "scale-x-0 opacity-0" : "opacity-80"
            }`}
          />
          <span
            className={`block h-[2px] w-full origin-center rounded-full bg-[var(--accent)] transition-all duration-300 ${
              open ? "-translate-y-[7px] -rotate-45" : ""
            }`}
          />
        </span>
      </button>

      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/55 backdrop-blur-sm transition-opacity duration-300 ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />

      {/* Slide-in drawer from the right */}
      <aside
        className={`fixed bottom-0 right-0 top-0 z-40 flex w-[min(300px,86vw)] flex-col border-l border-[var(--border)] bg-[rgba(6,18,13,0.97)] shadow-[-20px_0_50px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-transform duration-300 ease-out ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <span className="text-sm font-semibold tracking-wide text-[var(--muted)]">
            Menu
          </span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1.5 text-[var(--muted)] transition-colors hover:bg-white/5 hover:text-[var(--text)]"
            aria-label="Close"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
          {items
            .filter((i) => i.show)
            .map(({ href, label }) => {
              const on =
                href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-3 text-[15px] transition-all ${
                    on
                      ? "bg-[rgba(52,211,153,0.12)] font-semibold text-[var(--accent)] shadow-[inset_0_0_0_1px_rgba(52,211,153,0.25)]"
                      : "text-[var(--text)] hover:bg-white/5"
                  }`}
                >
                  <Icon name={label === "History" ? "History" : label} />
                  <span>
                    {label === "History" ? "Transaction history" : label}
                  </span>
                  {on && (
                    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]" />
                  )}
                </Link>
              );
            })}
        </nav>

        <div className="border-t border-[var(--border)] p-3">
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-[15px] text-[var(--muted)] transition-colors hover:bg-[rgba(251,113,133,0.08)] hover:text-[var(--danger)]"
          >
            <Icon name="Log out" />
            <span>Log out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
