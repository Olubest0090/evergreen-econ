import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { setSession } from "@/lib/session";
import { exchangeCode, fetchGuildMember, fetchUser, normName } from "@/lib/discord";
import { fetchAllianceNations } from "@/lib/pnw";
import { syncBankrecs } from "@/lib/bankrecs";
import { claimLocutusPendingForNation } from "@/lib/locutusPending";
import {
  clientIp,
  isLoginRateLimited,
  logSecurityEvent,
  recordLoginAttempt,
  getSessionEpoch,
} from "@/lib/securityCore";

type Alliance = { alliance_id: number | null; guild_id: string | null };
type Roles = { guild_id: string | null; role_ids: string[] };
type Offshore = { offshore_alliance_id?: number | null };

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = process.env.SITE_URL || url.origin;
  const fail = (code: string, discordId?: string) => {
    void recordLoginAttempt({ ip: clientIp(req), discordId, success: false, reason: code });
    void logSecurityEvent({
      kind: "login_fail",
      ip: clientIp(req),
      discordId: discordId || null,
      path: "/api/auth/callback",
      detail: { code },
    });
    const response = NextResponse.redirect(new URL(`/login?error=${code}`, origin));
    response.cookies.delete("econ_oauth");
    return response;
  };

  try {
    const ip = clientIp(req);
    if (await isLoginRateLimited(ip)) {
      await recordLoginAttempt({ ip, success: false, reason: "rate_limited" });
      return fail("rate");
    }

    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const cookieState = req.headers
      .get("cookie")
      ?.match(/(?:^|;\s*)econ_oauth=([^;]+)/)?.[1];
    if (!code || !state || !cookieState || state !== cookieState) return fail("state");

    const token = await exchangeCode(code, `${origin}/api/auth/callback`);
    if (!token) return fail("discord");
    const user = await fetchUser(token);
    if (!user) return fail("discord");

    const supa = db();
    const { data: rows } = await supa
      .from("econ_settings")
      .select("key, value")
      .in("key", ["alliance", "econ_staff_roles", "member_roles", "sapling_roles", "offshore"]);
    const alliance = (rows?.find((row) => row.key === "alliance")?.value ?? {}) as Alliance;
    const roleCfg = (rows?.find((row) => row.key === "econ_staff_roles")?.value ?? {}) as Roles;
    const memberCfg = (rows?.find((row) => row.key === "member_roles")?.value ?? {}) as Roles;
    const saplingCfg = (rows?.find((row) => row.key === "sapling_roles")?.value ?? {}) as Roles;
    const offshore = (rows?.find((row) => row.key === "offshore")?.value ?? {}) as Offshore;
    if (!alliance.alliance_id || !alliance.guild_id) return fail("setup");

    // Hard exceptions: Discord user IDs allowed even if guild membership API fails
    const LOGIN_EXCEPTIONS = new Set(
      String(process.env.LOGIN_DISCORD_EXCEPTIONS || "1496974130422218833")
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    );
    const isException = LOGIN_EXCEPTIONS.has(String(user.id));

    let guildMember = await fetchGuildMember(token, String(alliance.guild_id), user.id);
    if (!guildMember && isException) {
      console.warn("login exception: treating as in-server", user.id, user.username);
      guildMember = { roles: [], via: "user" as const };
    }
    if (!guildMember) return fail("not_in_server");

    const staff = (roleCfg.role_ids ?? []).some((id) => guildMember!.roles.includes(String(id)));
    // Saplings role: same login authority as bloom, but restricted (no grant/warchest requests).
    // If user has saplings, it overrides bloom → restricted = true.
    const isSapling = (saplingCfg.role_ids ?? []).some((id) =>
      guildMember!.roles.includes(String(id))
    );
    let isMember =
      (memberCfg.role_ids ?? []).some((id) => guildMember!.roles.includes(String(id))) ||
      isSapling;
    if (!staff && !isMember && isException) {
      console.warn("login exception: granting member access", user.id, user.username);
      isMember = true;
    }

    // Allowed in-game alliances: main Evergreen + configured offshore (fallback 15718)
    const offshoreId = Number(offshore.offshore_alliance_id || 0) || 15718;
    const allianceIds = [
      ...new Set(
        [Number(alliance.alliance_id), offshoreId].filter((n) => Number.isFinite(n) && n > 0)
      ),
    ];

    const nationGroups = await Promise.all(allianceIds.map((id) => fetchAllianceNations(id)));
    const nations = nationGroups.flat();

    const mine = normName(user.username);
    const mineGlobal = normName(user.global_name);
    const matches = nations.filter((nation) => {
      if (!nation.discord) return false;
      const d = normName(nation.discord);
      return d === mine || (mineGlobal && d === mineGlobal);
    });
    if (matches.length === 0) return fail("no_nation");
    if (matches.length > 1) return fail("ambiguous");
    const nation = matches[0];
    if ((nation.alliance_position || "").toUpperCase() === "APPLICANT") {
      return fail("not_in_alliance");
    }

    // In main or offshore AA → allowed even without Discord Member role
    // (role still preferred for staff; exceptions already handled)
    const inAllowedAlliance = true; // matched from allowed alliance list above
    if (!staff && !isMember && !inAllowedAlliance) return fail("not_member");
    // If they have no member role but nation is in AA, still log them in as member
    if (!staff && !isMember && inAllowedAlliance) {
      console.log(
        "login: alliance member without Discord Member role — allowing",
        user.id,
        user.username,
        "nation",
        nation.id
      );
      isMember = true;
    }

    const nationId = Number(nation.id);
    const { data: existing } = await supa
      .from("econ_members")
      .select("id, status")
      .or(`discord_id.eq.${user.id},nation_id.eq.${nationId}`)
      .limit(5);
    if (existing?.some((member) => member.status === "suspended")) return fail("suspended");

    const { error } = await supa.from("econ_members").upsert(
      {
        discord_id: user.id,
        discord_username: user.username,
        nation_id: nationId,
        nation_name: nation.nation_name,
        leader_name: nation.leader_name,
        staff,
        restricted: isSapling,
        status: "active",
        last_login: new Date().toISOString(),
      },
      { onConflict: "nation_id" }
    );
    if (error) {
      console.error("member upsert failed:", error.message);
      return fail("server");
    }

    const { data: mem } = await supa
      .from("econ_members")
      .select("id")
      .eq("nation_id", nationId)
      .maybeSingle();

    if (mem?.id) {
      try {
        const claim = await claimLocutusPendingForNation(nationId, mem.id);
        console.log(
          `Locutus claim nation #${nationId}: claimed=${claim.claimed}` +
            (claim.error ? ` error=${claim.error}` : "")
        );
      } catch (e) {
        console.error("Locutus claim threw:", e);
      }
    }

    const __epoch = await getSessionEpoch(user.id);
    await setSession(user.id, staff, __epoch);
    await recordLoginAttempt({ ip, discordId: user.id, success: true, reason: "ok" });
    void logSecurityEvent({ kind: "login_ok", ip, discordId: user.id, path: "/api/auth/callback" });

    void syncBankrecs({ force: true }).catch((error) => {
      console.error("post-login bankrec sync:", error);
    });

    const response = NextResponse.redirect(new URL("/", origin));
    response.cookies.delete("econ_oauth");
    return response;
  } catch (error) {
    console.error("discord callback error:", error);
    return fail("server");
  }
}
