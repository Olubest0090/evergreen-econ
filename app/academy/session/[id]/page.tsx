import { redirect } from "next/navigation";
import TopMenu from "@/app/components/TopMenu";
import { getAcademyAccess } from "@/lib/academyAccess";
import { loadSession } from "@/lib/academyExam";
import ExamRunner from "./ExamRunner";

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await getAcademyAccess();
  if (!access) redirect("/");
  const sid = Number((await params).id);
  if (!Number.isInteger(sid)) redirect("/academy");
  const session = await loadSession(access, sid);
  if (!session) redirect("/academy");

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 px-4 pb-10 pt-5">
      <header className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{session.examTitle}</h1>
          <p className="text-xs text-[var(--muted)]">Answers save as you go</p>
        </div>
        <TopMenu staff={access.me.staff} restricted={access.me.restricted} />
      </header>
      <ExamRunner sessionId={session.id} initialRows={session.rows} startIndex={session.currentIndex} />
    </main>
  );
}
