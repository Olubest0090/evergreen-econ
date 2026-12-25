import { db } from "@/lib/supabase";

export type Prot = { alliance_id: number; name: string; created_at: string };

export async function listProts(): Promise<Prot[]> {
  const { data, error } = await db()
    .from("econ_prots")
    .select("alliance_id, name, created_at")
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []) as Prot[];
}

/** Alliance IDs registered as protectorates. */
export async function listProtAllianceIds(): Promise<number[]> {
  const { data, error } = await db().from("econ_prots").select("alliance_id");
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((r) => Number(r.alliance_id))
    .filter((n) => Number.isFinite(n) && n > 0);
}

export async function isProtAlliance(allianceId: number): Promise<boolean> {
  if (!Number.isFinite(allianceId) || allianceId <= 0) return false;
  const { data } = await db()
    .from("econ_prots")
    .select("alliance_id")
    .eq("alliance_id", allianceId)
    .maybeSingle();
  return !!data;
}

export async function getProtName(allianceId: number): Promise<string | null> {
  if (!Number.isFinite(allianceId) || allianceId <= 0) return null;
  const { data } = await db()
    .from("econ_prots")
    .select("name")
    .eq("alliance_id", allianceId)
    .maybeSingle();
  return data?.name ? String(data.name) : null;
}
