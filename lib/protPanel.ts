/** A prot's own Discord control panel. Same three buttons as ours, showing only their data. */
import { randomUUID } from "crypto";
import { db } from "@/lib/supabase";
import { getDiscordBotToken } from "@/lib/secrets";
import { panelChannelId } from "@/lib/econDiscordPanel";
import { getProtDepositTotals } from "@/lib/prot";
import { getProtBacking } from "@/lib/protBacking";
import { gql, protSend } from "@/lib/protBank";
import { marketWorth } from "@/lib/marketWorth";
import { rejectIfLocked } from "@/lib/lockdownGate";
import { RESOURCES } from "@/lib/resources";
import type { BankAmounts } from "@/lib/pnwBank";

async function discord(path: string, init: RequestInit = {}) {
  const token = await getDiscordBotToken();
  if (!token) throw new Error("The Discord bot token is not set");
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    ...init,
    headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`Discord ${res.status}: is the bot in your server with access to that channel?`);
  return res.json();
}

export async function postProtPanel(allianceId: number, channelId: string, discordId: string) {
  if (!/^\d{15,25}$/.test(channelId)) throw new Error("Enter a Discord channel ID");
  const channel = await discord(`/channels/${channelId}`);
  const ours = await panelChannelId();
  if (ours && (await discord(`/channels/${ours}`)).guild_id === channel.guild_id) {
    throw new Error("Choose a channel in your own server");
  }
  // The person posting must belong to that server
  await discord(`/guilds/${channel.guild_id}/members/${discordId}`);

  const button = (style: number, label: string, id: string) => ({
    type: 2, style, label, custom_id: `${id}:${allianceId}`,
  });
  await discord(`/channels/${channelId}/messages`, {
    method: "POST",
    body: JSON.stringify({
      embeds: [{
        title: "Econ — Controls",
        description:
          "• **Offshore now** — send your alliance bank → offshore (your gov)\n" +
          "• **Offshore balance** — what you have in the offshore\n" +
          "• **Member deposits value** — your members' balances and est. market worth",
        color: 0x22c55e,
      }],
      components: [{
        type: 1,
        components: [
          button(4, "Offshore now", "prot_panel_offshore"),
          button(2, "Offshore balance", "prot_panel_bal"),
          button(3, "Member deposits value", "prot_panel_deposits"),
        ],
      }],
    }),
  });
}

export async function isProtGovUser(discordId: string, allianceId: number): Promise<boolean> {
  const { data } = await db()
    .from("econ_members")
    .select("prot_gov, prot_leader, status")
    .eq("discord_id", discordId)
    .eq("alliance_id", allianceId)
    .maybeSingle();
  return !!data && data.status === "active" && !!(data.prot_gov || data.prot_leader);
}

const lines = (a: Record<string, number>) =>
  RESOURCES.filter((r) => Number(a[r] || 0) !== 0)
    .map((r) => `**${r}:** ${Number(a[r]).toLocaleString()}`)
    .join("\n");

async function report(title: string, amounts: Record<string, number>) {
  const worth = await marketWorth(amounts);
  return `**${title}**\n${lines(amounts) || "_Empty_"}\n**Est. market value:** ${worth?.label ?? "n/a"}`;
}

export async function protBalanceReply(allianceId: number) {
  return report("Your funds in the offshore", (await getProtBacking(allianceId)).available);
}

export async function protDepositsReply(allianceId: number) {
  return report("Member deposits on site", await getProtDepositTotals(allianceId));
}

/** Sends everything in the prot's bank to the offshore, like our own button. */
export async function protOffshoreAll(allianceId: number, discordId: string): Promise<string> {
  const locked = await rejectIfLocked("withdrawal");
  if (locked) return `❌ ${locked}`;
  const data = await gql(
    allianceId,
    `query($id:[Int]){ alliances(id:$id){ data { ${RESOURCES.join(" ")} } } }`,
    { id: [allianceId] }
  );
  const row = data.alliances?.data?.[0];
  if (!row) return "❌ Could not read your alliance bank";
  const amounts = Object.fromEntries(
    RESOURCES.map((r) => [r, Math.floor(Number(row[r] ?? 0) * 100) / 100] as const).filter(([, v]) => v > 0)
  ) as BankAmounts;
  if (!Object.keys(amounts).length) return "❌ Your bank is empty";

  const result = await protSend({
    allianceId, kind: "offshore", receiver: 0, amounts, requestId: randomUUID(), actor: discordId,
  });
  if (result.status !== "sent") return `❌ Offshore failed: ${result.error}`;
  return `✅ Bank → offshore.\n${lines(amounts)}${result.ref ? `\nRecord #${result.ref}` : ""}`;
}
