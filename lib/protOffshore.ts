/**
 * Detects prot alliance -> Evergreen offshore transfers from our offshore's bank records.
 * The bank record id is the primary key, so a transfer can only count once.
 */
import { db } from "@/lib/supabase";
import { getSetting, setSetting, type OffshoreConfig } from "@/lib/settings";
import { getOffshoreApiKey } from "@/lib/secrets";
import { listProtAllianceIds } from "@/lib/prot";
import { syncBankrecs } from "@/lib/bankrecs";
import { RESOURCES } from "@/lib/resources";

/** Only transfers from this moment on are detected; older ones are confirmed by hand. */
export async function offshoreSince(): Promise<string> {
  const saved = await getSetting<{ at?: string }>("prot_offshore_since", {});
  if (saved.at) return saved.at;
  const at = new Date().toISOString();
  const res = await setSetting("prot_offshore_since", { at });
  if (res?.error) throw new Error(res.error);
  return at;
}

export async function syncProtOffshore(minIntervalMs = 60_000): Promise<void> {
  const last = await getSetting<{ at?: string }>("prot_offshore_last", {});
  if (last.at && Date.now() - Date.parse(last.at) < minIntervalMs) return;

  const since = Date.parse(await offshoreSince());
  const cfg = await getSetting<OffshoreConfig | null>("offshore", null);
  const offshoreId = Number(cfg?.offshore_alliance_id || 0);
  const protIds = await listProtAllianceIds();
  const key = await getOffshoreApiKey();
  if (!offshoreId || !protIds.length || !key) return;

  for (let page = 1; page <= 5; page++) {
    const res = await fetch(`https://api.politicsandwar.com/graphql?api_key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        query: `query($page: Int, $sid: [Int], $rid: [Int]) {
          bankrecs(first: 100, page: $page, sid: $sid, stype: [2], rid: $rid, rtype: [2],
                   orderBy: [{ column: ID, order: DESC }]) {
            data { id date sid stype rid rtype ${RESOURCES.join(" ")} }
            paginatorInfo { hasMorePages }
          }
        }`,
        variables: { page, sid: protIds, rid: [offshoreId] },
      }),
    });
    const json = await res.json();
    if (!res.ok || json.errors?.length || !json.data?.bankrecs) {
      throw new Error("Could not read offshore bank records");
    }
    const data = (json.data.bankrecs.data ?? []) as Record<string, unknown>[];
    const rows = data
      .filter(
        (r) =>
          Number(r.stype) === 2 &&
          Number(r.rtype) === 2 &&
          Number(r.rid) === offshoreId &&
          protIds.includes(Number(r.sid)) &&
          Date.parse(String(r.date)) >= since
      )
      .map((r) => ({
        bankrec_id: Number(r.id),
        alliance_id: Number(r.sid),
        sent_at: String(r.date),
        amounts: Object.fromEntries(
          RESOURCES.map((k) => [k, Number(r[k] ?? 0)] as const).filter(([, v]) => v > 0)
        ),
      }));
    if (rows.length) {
      const { error } = await db()
        .from("econ_prot_offshore")
        .upsert(rows, { onConflict: "bankrec_id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
    const reachedOld = data.some((r) => Date.parse(String(r.date)) < since);
    if (!json.data.bankrecs.paginatorInfo?.hasMorePages || reachedOld) break;
  }
  await setSetting("prot_offshore_last", { at: new Date().toISOString() });
}

/** Used when a prot member opens Home or Bank. Never throws. */
export async function refreshProt(): Promise<void> {
  const job = Promise.allSettled([syncProtOffshore(), syncBankrecs({ minIntervalMs: 60_000 })]);
  const { after } = await import("next/server");
  after(() => job); // finish even if the page stops waiting
  await Promise.race([job, new Promise((done) => setTimeout(done, 8000))]);
}
