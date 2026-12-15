import { getMe, type Me } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { getSetting } from "@/lib/settings";
import { getDiscordBotToken } from "@/lib/secrets";

/**
 * Who may see the Academy: Saplings (restricted members) and the IA gov roles.
 * Everyone else, including other econ staff, is refused.
 *
 * IA roles = the two Evergreen IA gov role ids below, plus the role the Discord bot
 * stores with /govrole (guild_roles, role_type 'IA') if there is one. Set
 * ACADEMY_IA_ROLE_IDS (comma separated) in Vercel to override the built-in ids.
 *
 * Discord ids are bigger than JS can hold exactly, so ids are only ever handled as
 * strings here (role_id is cast to text in the query).
 */

const DISCORD_API = "https://discord.com/api/v10";
const IA_CACHE_MS = 60_000;
const iaCache = new Map<string, { at: number; value: boolean }>();

const DEFAULT_IA_ROLE_IDS = ["1496548614531453172", "1467795025156116501"];

function configuredIaRoleIds(): string[] {
  const fromEnv = (process.env.ACADEMY_IA_ROLE_IDS || "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s));
  return fromEnv.length ? fromEnv : DEFAULT_IA_ROLE_IDS;
}

export type AcademyAccess = {
  me: Me;
  sapling: boolean;
  ia: boolean;
  guildId: string;
};

export async function getGuildId(): Promise<string | null> {
  const alliance = await getSetting<{ guild_id?: string | number | null }>("alliance", {});
  return alliance.guild_id ? String(alliance.guild_id) : null;
}

async function botRegisteredIaRole(guildId: string): Promise<string | null> {
  try {
    const { data } = await db()
      .from("guild_roles")
      .select("role_id::text")
      .eq("guild_id", guildId)
      .eq("role_type", "IA")
      .maybeSingle();
    return data ? String((data as unknown as { role_id: string }).role_id) : null;
  } catch (e) {
    console.error("academy guild_roles lookup failed:", e);
    return null;
  }
}

async function hasIaRole(guildId: string, discordId: string): Promise<boolean> {
  const key = `${guildId}:${discordId}`;
  const hit = iaCache.get(key);
  if (hit && Date.now() - hit.at < IA_CACHE_MS) return hit.value;

  let value = false;
  try {
    const token = await getDiscordBotToken();
    if (token) {
      const allowed = new Set(configuredIaRoleIds());
      const registered = await botRegisteredIaRole(guildId);
      if (registered) allowed.add(registered);

      const res = await fetch(`${DISCORD_API}/guilds/${guildId}/members/${discordId}`, {
        headers: { Authorization: `Bot ${token}` },
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { roles?: string[] };
        value = (json.roles ?? []).map(String).some((r) => allowed.has(r));
      }
    }
  } catch (e) {
    console.error("academy IA check failed:", e); // fails closed
  }
  iaCache.set(key, { at: Date.now(), value });
  return value;
}

/** null = not logged in, or neither a Sapling nor IA. */
export async function getAcademyAccess(): Promise<AcademyAccess | null> {
  const me = await getMe();
  if (!me) return null;
  const guildId = await getGuildId();
  if (!guildId) return null;
  const sapling = me.restricted;
  const ia = await hasIaRole(guildId, me.discordId);
  if (!sapling && !ia) return null;
  return { me, sapling, ia, guildId };
}
