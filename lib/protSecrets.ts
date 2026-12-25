/**
 * Prot leaders' P&W API keys, encrypted with AES-256-GCM using PROT_KEY_SECRET.
 * The raw key is never sent to a browser or logged.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { db } from "@/lib/supabase";

function cipherKey(): Buffer {
  const s = process.env.PROT_KEY_SECRET || "";
  if (s.length < 32) throw new Error("PROT_KEY_SECRET is not set");
  return createHash("sha256").update(s).digest();
}

function encrypt(plain: string, allianceId: number): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cipherKey(), iv);
  c.setAAD(Buffer.from(String(allianceId)));
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

function decrypt(stored: string, allianceId: number): string {
  const [iv, tag, body] = stored.split(".").map((p) => Buffer.from(p, "base64"));
  const d = createDecipheriv("aes-256-gcm", cipherKey(), iv, { authTagLength: 16 });
  d.setAAD(Buffer.from(String(allianceId)));
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

/** The stored row, only if the person who saved it is still the active leader. */
async function currentRow(allianceId: number) {
  const supa = db();
  const { data: row, error } = await supa
    .from("econ_prot_secrets")
    .select("api_key_enc, set_by, updated_at")
    .eq("alliance_id", allianceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return null;
  const { data: leader } = await supa
    .from("econ_members")
    .select("discord_id")
    .eq("alliance_id", allianceId)
    .eq("prot_leader", true)
    .eq("status", "active")
    .maybeSingle();
  return leader && String(leader.discord_id) === String(row.set_by) ? row : null;
}

export async function protKeyStatus(allianceId: number) {
  const row = await currentRow(allianceId);
  return { set: !!row, updatedAt: row ? String(row.updated_at) : null };
}

/** Server-side use only. */
export async function getProtApiKey(allianceId: number): Promise<string | null> {
  const row = await currentRow(allianceId);
  return row ? decrypt(String(row.api_key_enc), allianceId) : null;
}

/** Checks with P&W that the key belongs to this nation and alliance, then stores it. */
export async function saveProtApiKey(opts: {
  allianceId: number;
  nationId: number;
  discordId: string;
  apiKey: string;
}): Promise<{ ok: true } | { error: string }> {
  let nation: { id?: unknown; alliance_id?: unknown } | undefined;
  try {
    const res = await fetch(
      `https://api.politicsandwar.com/graphql?api_key=${encodeURIComponent(opts.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: "{ me { nation { id alliance_id } } }" }),
        cache: "no-store",
      }
    );
    const json = await res.json();
    nation = json?.data?.me?.nation;
  } catch {
    return { error: "Could not check the key with Politics & War. Try again." };
  }
  if (!nation) return { error: "Politics & War did not accept that key." };
  if (Number(nation.id) !== opts.nationId) return { error: "That key belongs to a different nation." };
  if (Number(nation.alliance_id) !== opts.allianceId) {
    return { error: "That nation is not in this alliance." };
  }
  const { error } = await db().from("econ_prot_secrets").upsert({
    alliance_id: opts.allianceId,
    api_key_enc: encrypt(opts.apiKey, opts.allianceId),
    set_by: opts.discordId,
    updated_at: new Date().toISOString(),
  });
  return error ? { error: "Could not save the key." } : { ok: true };
}

export async function removeProtApiKey(allianceId: number) {
  const { error } = await db().from("econ_prot_secrets").delete().eq("alliance_id", allianceId);
  if (error) throw new Error(error.message);
}
