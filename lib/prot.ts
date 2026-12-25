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
