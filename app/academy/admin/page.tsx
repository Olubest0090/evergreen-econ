import { redirect } from "next/navigation";
import TopMenu from "@/app/components/TopMenu";
import { getAcademyAccess } from "@/lib/academyAccess";
import { loadAdmin } from "@/lib/academyAdmin";
import AdminClient from "./AdminClient";

export const dynamic = "force-dynamic";

const TABS = ["subjects", "materials", "questions", "exams", "grading"] as const;
const TITLES: Record<(typeof TABS)[number], string> = {
  subjects: "Subjects",
  materials: "Study materials",
  questions: "Question bank",
  exams: "Exams",
  grading: "Grading",
};

export default async function AcademyAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const access = await getAcademyAccess();
  if (!access) redirect("/");
  if (!access.ia) redirect("/academy");
  const raw = (await searchParams).tab ?? "subjects";
  const tab = (TABS as readonly string[]).includes(raw) ? (raw as (typeof TABS)[number]) : "subjects";
  const data = await loadAdmin(access, tab);

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 px-4 pb-10 pt-5">
      <header className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">{TITLES[tab]}</h1>
          <p className="text-xs text-[var(--muted)]">
            Academy staff <span className="chip chip-gold ml-1">IA</span>
          </p>
        </div>
        <TopMenu staff={access.me.staff} restricted={access.me.restricted} />
      </header>
      <AdminClient tab={tab} data={data} />
    </main>
  );
}
