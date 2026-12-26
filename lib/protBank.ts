/** Prot bank tools: offshore (prot bank -> us), send and disburse (our offshore, prot's funds). */
import { db } from "@/lib/supabase";
import { getSetting, type OffshoreConfig } from "@/lib/settings";
import { getBotKeyApiKey, getVerifiedBotKey } from "@/lib/secrets";
import { getProtApiKey } from "@/lib/protSecrets";
import { getProtBacking } from "@/lib/protBacking";
import { bankWithdraw, bankWithdrawArgs, BANK_RESOURCES, type BankAmounts } from "@/lib/pnwBank";

export type Kind = "offshore" | "send" | "disburse";
export type SendResult = { status: "sent" | "failed" | "unknown"; ref?: string | null; error?: string };

/** Errors where P&W may still have moved the money. */
const UNCLEAR = /fetch failed|HTTP 5|returned no data|timeout|abort|network|terminated|socket|ECONN|internal server/i;

async function leaderHeaders(allianceId: number) {
  const key = await getProtApiKey(allianceId);
  if (!key) throw new Error("The leader has not saved an API key");
  const botKey = await getVerifiedBotKey();
  const owner = await getBotKeyApiKey();
  if (!botKey || !owner) throw new Error("VERIFIED_BOT_KEY and BOT_KEY_API_KEY must both be set");
  return {
    url: `https://api.politicsandwar.com/graphql?api_key=${encodeURIComponent(key)}`,
    headers: { "Content-Type": "application/json", "X-Bot-Key": botKey, "X-Api-Key": owner },
  };
}

export async function gql(allianceId: number, query: string, variables: Record<string, unknown> = {}) {
  const { url, headers } = await leaderHeaders(allianceId);
  const res = await fetch(url, { method: "POST", headers, body: JSON.stringify({ query, variables }), cache: "no-store" });
  if (!res.ok) throw new Error(`P&W API HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors[0].message);
  if (!json.data) throw new Error("P&W API returned no data");
  return json.data;
}

export async function testConnection(allianceId: number) {
  const data = await gql(allianceId, "{ me { nation { nation_name alliance_id } } }");
  return data.me?.nation as { nation_name: string; alliance_id: string };
}

/** From the prot's own bank into Evergreen's offshore alliance. */
async function offshoreFromProt(allianceId: number, offshoreId: number, amounts: BankAmounts): Promise<string | null> {
  const args = await bankWithdrawArgs("offshore");
  const type = (n: string) => args.find((a) => a.name === n)?.type;
  const receiverType = type("receiver_type");
  if (!receiverType) throw new Error("This API cannot pay an alliance");
  const decl = [`$receiver: ${type("receiver")}`, `$receiver_type: ${receiverType}`, "$note: String"];
  const call = ["receiver: $receiver", "receiver_type: $receiver_type", "note: $note"];
  const vars: Record<string, unknown> = { receiver: String(offshoreId), receiver_type: 2, note: "Prot offshore" };
  for (const k of BANK_RESOURCES) {
    if (!amounts[k]) continue;
    decl.push(`$${k}: Float`);
    call.push(`${k}: $${k}`);
    vars[k] = amounts[k];
  }
  const data = await gql(allianceId, `mutation(${decl.join(", ")}) { bankWithdraw(${call.join(", ")}) { id } }`, vars);
  return data.bankWithdraw?.id != null ? String(data.bankWithdraw.id) : null;
}

/**
 * Logs the send first (only one live send per alliance), checks funds with that
 * reservation counted, then pays. Unclear results stay counted and are never retried.
 */
export async function protSend(opts: {
  allianceId: number;
  kind: Kind;
  receiver: number;
  amounts: BankAmounts;
  requestId: string;
  actor: string;
}): Promise<SendResult> {
  const supa = db();
  // A send that never finished (server cut off) becomes "unknown"
  await supa
    .from("econ_prot_sends")
    .update({ status: "unknown", error: "Did not finish. Check in game." })
    .eq("alliance_id", opts.allianceId)
    .eq("status", "sending")
    .lt("created_at", new Date(Date.now() - 3 * 60_000).toISOString());

  const { data: row, error } = await supa
    .from("econ_prot_sends")
    .insert({
      request_id: opts.requestId,
      alliance_id: opts.allianceId,
      kind: opts.kind,
      receiver: opts.receiver,
      amounts: opts.amounts,
      created_by: opts.actor,
    })
    .select("id")
    .single();
  if (error || !row) {
    return { status: "failed", error: "Already submitted, or another send is still running" };
  }

  const finish = async (result: SendResult) => {
    await supa
      .from("econ_prot_sends")
      .update({ status: result.status, bank_ref: result.ref ?? null, error: result.error?.slice(0, 250) ?? null })
      .eq("id", row.id);
    await supa.from("econ_audit_log").insert({
      actor_discord_id: opts.actor,
      action: `prot_${opts.kind}_${result.status}`,
      details: { allianceId: opts.allianceId, receiver: opts.receiver, amounts: opts.amounts, record: result.ref ?? null },
    });
    return result;
  };
  const classify = (message: string): SendResult => ({
    status: UNCLEAR.test(message) ? "unknown" : "failed",
    error: UNCLEAR.test(message) ? `Unclear result, check in game: ${message}` : message,
  });

  try {
    if (opts.kind === "offshore") {
      const cfg = await getSetting<OffshoreConfig | null>("offshore", null);
      const offshoreId = Number(cfg?.offshore_alliance_id || 0);
      if (!offshoreId) return finish({ status: "failed", error: "Offshore is not set up" });
      return finish({ status: "sent", ref: await offshoreFromProt(opts.allianceId, offshoreId, opts.amounts) });
    }
  } catch (e) {
    return finish(classify(e instanceof Error ? e.message : "Send failed"));
  }

  try {
    const { available } = await getProtBacking(opts.allianceId);
    const short = Object.keys(opts.amounts).filter((k) => (available[k] ?? -1) < 0);
    if (short.length) return finish({ status: "failed", error: `Not enough offshored: ${short.join(", ")}` });
  } catch {
    return finish({ status: "failed", error: "Could not check the offshored balance" });
  }

  const paid = await bankWithdraw({
    actor: "offshore",
    receiver: opts.receiver,
    receiverType: "nation",
    amounts: opts.amounts,
    note: "Prot send",
  });
  return finish(paid.ok ? { status: "sent", ref: paid.id } : classify(paid.error));
}
