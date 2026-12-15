import { redirect } from "next/navigation";
import TopMenu from "@/app/components/TopMenu";
import { getAcademyAccess } from "@/lib/academyAccess";
import { getExamIntro } from "@/lib/academyExam";
import StartButton from "./StartButton";

export const dynamic = "force-dynamic";

export default async function ExamIntroPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await getAcademyAccess();
  if (!access) redirect("/");
  const examId = Number((await params).id);
  if (!Number.isInteger(examId)) redirect("/academy");
  const intro = await getExamIntro(access, examId);
  if (!intro) redirect("/academy");

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 px-4 pb-10 pt-5">
      <header className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">{intro.title}</h1>
          <p className="text-xs text-[var(--muted)]">
            {intro.questionCount} question(s) · {intro.totalMarks} mark(s)
          </p>
        </div>
        <TopMenu staff={access.me.staff} restricted={access.me.restricted} />
      </header>

      <section className="card space-y-3">
        {intro.instructions && <p className="whitespace-pre-wrap text-sm">{intro.instructions}</p>}
        <ul className="space-y-1 text-sm text-[var(--muted)]">
          <li>• Your answers save as you go. You can leave and carry on later.</li>
          <li>• You review everything before submitting. Submitted answers can&apos;t be changed.</li>
          <li>• IA marks your exam by hand and you get your result by DM.</li>
        </ul>
        {intro.blocked ? (
          <p className="rounded-xl bg-black/25 p-3 text-sm">{intro.blocked}</p>
        ) : (
          <StartButton examId={examId} resume={intro.resume} />
        )}
        <a href="/academy" className="btn-ghost w-full">
          Back to Academy
        </a>
      </section>
    </main>
  );
}
