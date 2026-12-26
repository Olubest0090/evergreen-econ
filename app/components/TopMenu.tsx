"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, Suspense } from "react";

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
  Academy: (
    <>
      <path d="m2 9 10-5 10 5-10 5L2 9Z" />
      <path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5" />
      <path d="M22 9v6" />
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
  Tab: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 9h16" />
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
      {icons[name] ?? icons.Tab}
    </svg>
  );
}

/** Gov top-row tabs (same set that used to be the horizontal pills). */
const GOV_TABS: { href: string; label: string; tab?: string }[] = [
  { href: "/gov?tab=overview", label: "Overview", tab: "overview" },
  { href: "/gov?tab=requests", label: "Requests", tab: "requests" },
  { href: "/gov?tab=withdrawals", label: "Withdrawals", tab: "withdrawals" },
  { href: "/gov?tab=members", label: "Members", tab: "members" },
  { href: "/gov?tab=import", label: "Import", tab: "import" },
  { href: "/gov?tab=grants", label: "Grants", tab: "grants" },
  { href: "/gov?tab=audit", label: "Audit", tab: "audit" },
  { href: "/gov?tab=warchest", label: "Warchest", tab: "warchest" },
  { href: "/gov?tab=roles", label: "Roles", tab: "roles" },
  { href: "/gov?tab=log", label: "Log", tab: "log" },
  { href: "/gov?tab=offshore", label: "Offshore", tab: "offshore" },
  { href: "/gov/prots", label: "Prots" },
  { href: "/gov/prots/inbox", label: "Prot requests" },
  { href: "/gov/disburse", label: "Disburse" },
  { href: "/gov/send", label: "Send" },
];

/** Prot gov menu: their own alliance only. */
const PROT_TABS: { href: string; label: string; view?: string }[] = [
  { href: "/prot/gov/panel?view=overview", label: "Overview", view: "overview" },
  { href: "/prot/gov", label: "Requests & members" },
  { href: "/prot/gov/panel?view=warchest", label: "Warchest", view: "warchest" },
  { href: "/prot/gov/panel?view=audit", label: "Audit", view: "audit" },
  { href: "/prot/gov/grants?view=grants", label: "Grants", view: "grants" },
  { href: "/prot/gov/bank?view=offshore", label: "Send to offshore", view: "offshore" },
  { href: "/prot/gov/bank?view=send", label: "Send", view: "send" },
  { href: "/prot/gov/bank?view=disburse", label: "Disburse", view: "disburse" },
  { href: "/prot/gov/records?view=withdrawals", label: "Withdrawals", view: "withdrawals" },
  { href: "/prot/gov/records?view=offshore", label: "Offshore", view: "offshore" },
  { href: "/prot/gov/records?view=log", label: "Log", view: "log" },
  { href: "/prot/gov/key", label: "API key (leader)" },
];

/** Academy sub-menu. Members get Overview; IA also get the staff tabs. */
const ACADEMY_MEMBER_TABS: { href: string; label: string }[] = [
  { href: "/academy", label: "Overview" },
];
const ACADEMY_IA_TABS: { href: string; label: string; tab: string }[] = [
  { href: "/academy/admin?tab=subjects", label: "Subjects", tab: "subjects" },
  { href: "/academy/admin?tab=materials", label: "Materials", tab: "materials" },
  { href: "/academy/admin?tab=questions", label: "Questions", tab: "questions" },
  { href: "/academy/admin?tab=exams", label: "Exams", tab: "exams" },
  { href: "/academy/admin?tab=grading", label: "Grading", tab: "grading" },
];

// The Academy link is only for Saplings and the IA roles. The server decides
// (/api/academy/access); the answer is remembered for the rest of the visit.
type AcademyAccessState = { allowed: boolean; ia: boolean };
let academyCache: AcademyAccessState | null = null;

function TopMenuInner({
  staff,
  restricted = false,
  owner = false,
  protGov = false,
}: {
  staff: boolean;
  restricted?: boolean;
  owner?: boolean;
  protGov?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [academy, setAcademy] = useState<AcademyAccessState>(academyCache ?? { allowed: false, ia: false });
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const onGov =
    pathname === "/gov" ||
    pathname.startsWith("/gov/") ||
    pathname.startsWith("/owner-security");
  const onProtGov = pathname.startsWith("/prot/gov");
  const onAcademy = pathname === "/academy" || pathname.startsWith("/academy/");

  useEffect(() => {
    if (academyCache !== null) return;
    let cancelled = false;
    fetch("/api/academy/access", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { allowed: false, ia: false }))
      .then((j: { allowed?: boolean; ia?: boolean }) => {
        academyCache = { allowed: !!j.allowed, ia: !!j.ia };
        if (!cancelled) setAcademy(academyCache);
      })
      .catch(() => {
        if (!cancelled) setAcademy({ allowed: false, ia: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    if (open) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const mainItems: { href: string; label: string; show: boolean }[] = [
    { href: "/", label: "Home", show: true },
    { href: "/bank", label: "Bank", show: true },
    { href: "/requests", label: "Requests", show: !restricted },
    { href: "/academy", label: "Academy", show: academy.allowed },
    { href: "/gov", label: "Gov", show: staff },
    { href: "/prot/gov", label: "Prot gov", show: protGov && !staff },
    { href: "/history", label: "History", show: true },
  ];

  const currentGovTab = searchParams.get("tab") || "overview";
  const currentAcademyTab = searchParams.get("tab") || "subjects";

  async function logout() {
    setOpen(false);
    academyCache = null;
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  function isActive(href: string, tab?: string) {
    if (href === "/") return pathname === "/";
    if (href.startsWith("/gov?")) {
      return pathname === "/gov" && currentGovTab === (tab || "overview");
    }
    if (href === "/gov") return pathname === "/gov" || (pathname.startsWith("/gov/") && !pathname.startsWith("/gov/prots"));
    if (href === "/gov/prots") return pathname === href;
    if (href === "/prot/gov") return pathname.startsWith("/prot/gov");
    return pathname === href || pathname.startsWith(href + "/");
  }

  function isAcademyActive(href: string, tab?: string) {
    if (tab) {
      if (pathname.startsWith("/academy/admin/grade")) return tab === "grading";
      return pathname === "/academy/admin" && currentAcademyTab === tab;
    }
    // Overview: the member pages (page itself, exams, sessions)
    return !pathname.startsWith("/academy/admin");
  }

  const linkClass = (on: boolean) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-3 text-[15px] transition-all ${
      on
        ? "bg-[rgba(52,211,153,0.12)] font-semibold text-[var(--accent)] shadow-[inset_0_0_0_1px_rgba(52,211,153,0.25)]"
        : "text-[var(--text)] hover:bg-white/5"
    }`;

  const dot = (
    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]" />
  );

  return (
    <>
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

      <div
        className={`fixed inset-0 z-40 bg-black/55 backdrop-blur-sm transition-opacity duration-300 ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />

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
            {onGov ? "Gov menu" : onProtGov ? "Prot gov menu" : onAcademy ? "Academy menu" : "Menu"}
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
          {onGov ? (
            <>
              <Link href="/" className={linkClass(pathname === "/")}>
                <Icon name="Home" />
                <span>Home</span>
                {pathname === "/" && dot}
              </Link>

              <p className="mb-1 mt-3 px-3.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Econ gov
              </p>

              {GOV_TABS.map(({ href, label, tab }) => {
                const on = isActive(href, tab);
                return (
                  <Link key={href} href={href} className={linkClass(on)}>
                    <Icon name="Tab" />
                    <span>{label}</span>
                    {on && dot}
                  </Link>
                );
              })}

              {owner && (
                <Link
                  href="/owner-security"
                  className={linkClass(pathname.startsWith("/owner-security"))}
                >
                  <Icon name="Tab" />
                  <span>Security</span>
                  {pathname.startsWith("/owner-security") && dot}
                </Link>
              )}
            </>
          ) : onProtGov ? (
            <>
              <Link href="/" className={linkClass(false)}>
                <Icon name="Home" />
                <span>Home</span>
              </Link>

              <p className="mb-1 mt-3 px-3.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Prot gov
              </p>

              {PROT_TABS.map(({ href, label, view }) => {
                const on = view
                  ? href.startsWith(pathname + "?") && (searchParams.get("view") || "withdrawals") === view
                  : pathname === href;
                return (
                  <Link key={href} href={href} className={linkClass(on)}>
                    <Icon name="Tab" />
                    <span>{label}</span>
                    {on && dot}
                  </Link>
                );
              })}
            </>
          ) : onAcademy ? (
            <>
              <Link href="/" className={linkClass(false)}>
                <Icon name="Home" />
                <span>Home</span>
              </Link>

              <p className="mb-1 mt-3 px-3.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Academy
              </p>

              {ACADEMY_MEMBER_TABS.map(({ href, label }) => {
                const on = isAcademyActive(href);
                return (
                  <Link key={href} href={href} className={linkClass(on)}>
                    <Icon name="Academy" />
                    <span>{label}</span>
                    {on && dot}
                  </Link>
                );
              })}

              {academy.ia && (
                <>
                  <p className="mb-1 mt-3 px-3.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    IA tools
                  </p>
                  {ACADEMY_IA_TABS.map(({ href, label, tab }) => {
                    const on = isAcademyActive(href, tab);
                    return (
                      <Link key={href} href={href} className={linkClass(on)}>
                        <Icon name="Tab" />
                        <span>{label}</span>
                        {on && dot}
                      </Link>
                    );
                  })}
                </>
              )}
            </>
          ) : (
            mainItems
              .filter((i) => i.show)
              .map(({ href, label }) => {
                const on = isActive(href);
                return (
                  <Link key={href} href={href} className={linkClass(on)}>
                    <Icon name={label === "History" ? "History" : label} />
                    <span>
                      {label === "History" ? "Transaction history" : label}
                    </span>
                    {on && dot}
                  </Link>
                );
              })
          )}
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

export default function TopMenu(props: {
  staff: boolean;
  restricted?: boolean;
  owner?: boolean;
  protGov?: boolean;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-11 w-11 rounded-xl border border-[var(--border)] bg-[rgba(15,33,25,0.9)]" />
      }
    >
      <TopMenuInner {...props} />
    </Suspense>
  );
}
