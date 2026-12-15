import { redirect } from "next/navigation";
import TopMenu from "@/app/components/TopMenu";
import { getAcademyAccess } from "@/lib/academyAccess";
import { loadAcademy, safeUrl } from "@/lib/academy";
import AskTutor from "./AskTutor";

export const dynamic = "force-dynamic";

const DOC_LABEL = {
  official: "🟢 Official Evergreen",
  mechanics: "🔵 Game mechanics",
  community: "🟠 Community (not policy)",
} as const;

// Kept word for word from the Discord bot's /academy policy. Government should confirm it is still current.
const POLICY_LINES = [
  "Applies to Saplings with fewer than 20 cities (under C20).",
  "Saplings are encouraged to raid.",
  "At least $250,000,000 deposited in the bank is required before taking the Bloom test.",
  "Once that bank requirement is reached, the member may take the test for upgrade to Bloom.",
  "Grants are unavailable to members under C20; full access requires meeting the requirements.",
];

function fmtMarks(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export default async function AcademyPage() {
  const access = await getAcademyAccess();
  if (!access) redirect("/");
  const { me, guildId } = access;
  const { subjects, materials, exams, submissions } = await loadAcademy(guildId, me.discordId);

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 px-4 pb-10 pt-5">
      <header className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">🌱 Evergreen Academy</h1>
          <p className="text-xs text-[var(--muted)]">
            Study the approved materials, then prove it.
            {access.ia && <span className="chip chip-gold ml-2">IA</span>}
          </p>
        </div>
        <TopMenu staff={me.staff} restricted={me.restricted} />
      </header>

      <section className="card">
        <h2 className="mb-2 text-sm font-semibold text-[var(--muted)]">Study</h2>
        {subjects.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No subjects have been added yet.</p>
        ) : (
          <div className="space-y-2">
            {subjects.map((s) => {
              const docs = materials.filter((m) => m.subject_id === s.id);
              return (
                <details key={s.id} className="rounded-xl bg-black/25 p-3">
                  <summary className="cursor-pointer font-semibold">{s.name}</summary>
                  {s.description && (
                    <p className="mt-1 text-xs text-[var(--muted)]">{s.description}</p>
                  )}
                  {docs.length === 0 ? (
                    <p className="mt-2 text-sm text-[var(--muted)]">No approved materials yet.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {docs.map((m) => {
                        const href = safeUrl(m.url);
                        return (
                          <li key={m.id}>
                            <span className="text-[10.5px] text-[var(--muted)]">{DOC_LABEL[m.doc_type]}</span>
                            <br />
                            {href ? (
                              <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
                                {m.title}
                              </a>
                            ) : (
                              m.title
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </details>
              );
            })}
          </div>
        )}
        <p className="mt-3 text-[10.5px] text-[var(--muted)]">
          Only 🟢 official documents are Evergreen policy.
        </p>
      </section>

      <section className="card">
        <h2 className="mb-2 text-sm font-semibold text-[var(--muted)]">Ask the tutor</h2>
        <AskTutor />
      </section>

      <section className="card">
        <h2 className="mb-2 text-sm font-semibold text-[var(--muted)]">Exams</h2>
        {exams.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No exams are open right now.</p>
        ) : (
          <div className="space-y-2">
            {exams.map((e) => (
              <a key={e.id} href={`/academy/exam/${e.id}`} className="btn-ghost w-full justify-between">
                <span>{e.title}</span>
                <span aria-hidden="true">→</span>
              </a>
            ))}
          </div>
        )}
        <p className="mt-2 text-[10.5px] text-[var(--muted)]">
          IA marks every exam by hand. You get your result by DM and here under My progress.
        </p>
      </section>

      <section className="card">
        <h2 className="mb-2 text-sm font-semibold text-[var(--muted)]">My progress</h2>
        {submissions.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">You haven&apos;t submitted any exams yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {submissions.map((s) => (
              <li key={s.id} className="rounded-xl bg-black/25 p-2.5">
                <div className="font-semibold">{s.exam_title}</div>
                <div className="text-xs text-[var(--muted)]">
                  {s.status === "graded" && s.final_score !== null
                    ? `✅ ${fmtMarks(s.final_score)}/${s.total_marks}`
                    : s.status === "resubmit_requested"
                      ? "🔁 IA asked you to resubmit"
                      : "⏳ Waiting for IA"}
                </div>
                {s.feedback && <p className="mt-1 text-xs">{s.feedback}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-[var(--muted)]">
            Saplings → Bloom: current requirements
          </summary>
          <p className="mt-2 text-xs text-[var(--muted)]">This is the current IA announcement:</p>
          <ul className="mt-2 space-y-1 text-sm">
            {POLICY_LINES.map((l) => (
              <li key={l}>• {l}</li>
            ))}
          </ul>
          <p className="mt-2 text-[10.5px] text-[var(--muted)]">
            The announcement does not specify a pass mark or automatic promotion. IA reviews and grades exams for now.
            The stated purpose is training, not punishment.
          </p>
        </details>
      </section>
    </main>
  );
}
