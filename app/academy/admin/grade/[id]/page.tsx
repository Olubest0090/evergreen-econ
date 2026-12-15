import { redirect } from "next/navigation";
import TopMenu from "@/app/components/TopMenu";
import { getAcademyAccess } from "@/lib/academyAccess";
import { loadGrade } from "@/lib/academyAdmin";
import GradeClient from "./GradeClient";

export const dynamic = "force-dynamic";

export default async function GradePage({ params }: { params: Promise<{ id: string }> }) {
  const access = await getAcademyAccess();
  if (!access) redirect("/");
  if (!access.ia) redirect("/academy");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) redirect("/academy/admin?tab=grading");
  const grade = await loadGrade(access, id);
  if (!grade) redirect("/academy/admin?tab=grading");

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 px-4 pb-10 pt-5">
      <header className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">
            ACA-{String(grade.id).padStart(5, "0")} · {grade.examTitle}
          </h1>
          <p className="text-xs text-[var(--muted)]">
            {grade.username || "?"}
            {grade.subjectName ? ` · ${grade.subjectName}` : ""} · {grade.totalMarks} marks
          </p>
        </div>
        <TopMenu staff={access.me.staff} restricted={access.me.restricted} />
      </header>
      {grade.status !== "pending" ? (
        <section className="card space-y-3">
          <p className="text-sm">
            This submission was already {grade.status === "graded" ? "graded" : "sent back for resubmission"}.
          </p>
          <a href="/academy/admin?tab=grading" className="btn w-full">
            Back to grading
          </a>
        </section>
      ) : (
        <GradeClient
          submissionId={grade.id}
          totalMarks={grade.totalMarks}
          answers={grade.answers}
          initialMarks={grade.marks}
        />
      )}
    </main>
  );
}
