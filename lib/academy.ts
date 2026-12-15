import { db } from "@/lib/supabase";

// Reads the acad_* tables the Discord bot already created (same Supabase project).
// discord_user_id / guild_id are bigint: they are only used as string filters and
// are never selected back, so they cannot lose precision in JavaScript.

export type Subject = { id: number; slug: string; name: string; description: string | null };
export type Material = {
  id: number;
  subject_id: number;
  title: string;
  url: string;
  doc_type: "official" | "mechanics" | "community";
};
export type ExamSummary = { id: number; title: string; subject_id: number };
export type MySubmission = {
  id: number;
  exam_title: string;
  total_marks: number;
  status: "pending" | "graded" | "resubmit_requested";
  final_score: number | null;
  feedback: string | null;
  submitted_at: string;
};

export function safeUrl(url: string): string | null {
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : null;
}

export async function loadAcademy(guildId: string, discordId: string) {
  const supa = db();
  const [subjects, materials, exams, subs] = await Promise.all([
    supa
      .from("acad_subjects")
      .select("id, slug, name, description")
      .eq("guild_id", guildId)
      .eq("active", true)
      .order("sort_order")
      .order("id"),
    supa
      .from("acad_materials")
      .select("id, subject_id, title, url, doc_type")
      .eq("guild_id", guildId)
      .eq("active", true)
      .order("id"),
    supa
      .from("acad_exams")
      .select("id, title, subject_id")
      .eq("guild_id", guildId)
      .eq("active", true)
      .order("id"),
    supa
      .from("acad_submissions")
      .select("id, exam_title, total_marks, status, final_score, feedback, submitted_at")
      .eq("guild_id", guildId)
      .eq("discord_user_id", discordId)
      .order("id", { ascending: false })
      .limit(10),
  ]);

  return {
    subjects: (subjects.data ?? []) as Subject[],
    materials: (materials.data ?? []) as Material[],
    exams: (exams.data ?? []) as ExamSummary[],
    submissions: ((subs.data ?? []) as MySubmission[]).map((s) => ({
      ...s,
      final_score: s.final_score === null ? null : Number(s.final_score),
    })),
  };
}
