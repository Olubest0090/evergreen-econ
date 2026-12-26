import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { setSession } from "@/lib/session";
import { exchangeCode, fetchGuildMember, fetchUser, normName } from "@/lib/discord";
import { fetchAllianceNations } from "@/lib/pnw";
import { syncBankrecs } from "@/lib/bankrecs";
import { claimLocutusPendingForNation } from "@/lib/locutusPending";
import { listProtAllianceIds } from "@/lib/prot";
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

    // Staff / member roles only apply when the user is in Evergreen's Discord guild.
    // Prot members do not need Evergreen Discord membership.
    const staffFromRoles =
      !!guildMember &&
      (roleCfg.role_ids ?? []).some((id) => guildMember!.roles.includes(String(id)));
    const isSapling =
      !!guildMember &&
      (saplingCfg.role_ids ?? []).some((id) => guildMember!.roles.includes(String(id)));
    let isMember =
      (!!guildMember &&
        (memberCfg.role_ids ?? []).some((id) => guildMember!.roles.includes(String(id)))) ||
      isSapling;
    if (!staffFromRoles && !isMember && isException && guildMember) {
      console.warn("login exception: granting member access", user.id, user.username);
      isMember = true;
    }

    // Allowed in-game alliances: main Evergreen + configured offshore + registered prots
    const offshoreId = Number(offshore.offshore_alliance_id || 0) || 15718;
    let protIds: number[] = [];
    try {
      protIds = await listProtAllianceIds();
    } catch (e) {
      console.error("listProtAllianceIds failed:", e);
    }
    const evergreenIds = [
      ...new Set(
        [Number(alliance.alliance_id), offshoreId].filter((n) => Number.isFinite(n) && n > 0)
      ),
    ];
    const allianceIds = [...new Set([...evergreenIds, ...protIds])];

    const nationGroups = await Promise.all(
      allianceIds.map(async (id) => {
        const list = await fetchAllianceNations(id);
        return list.map((n) => ({ ...n, _allianceId: id }));
      })
    );
    const nations = nationGroups.flat();

    const mine = normName(user.username);
    const mineGlobal = normName(user.global_name);
    const matches = nations.filter((nation) => {
      if (!nation.discord) return false;
      const d = normName(nation.discord);
      // Display names can be set to anything, so prot nations match the unique username only
      if (!evergreenIds.includes(Number(nation._allianceId))) return d === mine;
      return d === mine || (mineGlobal && d === mineGlobal);
    });
    if (matches.length === 0) {
      // If no nation match and not in Evergreen Discord → not_in_server or no_nation
      if (!guildMember) return fail("not_in_server");
      return fail("no_nation");
    }
    if (matches.length > 1) return fail("ambiguous");
    const nation = matches[0];
    if ((nation.alliance_position || "").toUpperCase() === "APPLICANT") {
      return fail("not_in_alliance");
    }

    // Prefer Evergreen/offshore when a nation appears under both (should not happen)
    const nationAllianceId: number | null = (() => {
      const aid = Number(nation._allianceId);
      if (!Number.isFinite(aid) || aid <= 0) return null;
      if (evergreenIds.includes(aid)) return aid;
      if (protIds.includes(aid)) return aid;
      return null;
    })();

    const isProtMember =
      nationAllianceId != null &&
      protIds.includes(nationAllianceId) &&
      !evergreenIds.includes(nationAllianceId);

    // Evergreen path still requires Discord guild presence (or exception)
    if (!isProtMember && !guildMember) return fail("not_in_server");

    // Prot members: full members of a registered prot AA — no Evergreen Discord required
    if (isProtMember && nationAllianceId != null) {
      // Force non-staff session for prot users
      const nationId = Number(nation.id);
      const { data: existing } = await supa
        .from("econ_members")
        .select("id, status, nation_id, discord_id, alliance_id")
        .or(`discord_id.eq.${user.id},nation_id.eq.${nationId}`)
        .limit(5);
      if (existing?.some((member) => member.status === "suspended")) return fail("suspended");

      // Gov role survives only for the same person, nation and alliance
      const sameAccount = !!existing?.some(
        (m) =>
          Number(m.nation_id) === nationId &&
          String(m.discord_id) === String(user.id) &&
          Number(m.alliance_id) === nationAllianceId
      );

      const { error } = await supa.from("econ_members").upsert(
        {
          discord_id: user.id,
          discord_username: user.username,
          nation_id: nationId,
          nation_name: nation.nation_name,
          leader_name: nation.leader_name,
          staff: false,
          restricted: false,
          alliance_id: nationAllianceId,
          status: "active",
          last_login: new Date().toISOString(),
          ...(sameAccount ? {} : { prot_gov: false, prot_leader: false }),
        },
        { onConflict: "nation_id" }
      );
      if (error) {
        console.error("prot member upsert failed:", error.message);
        return fail("server");
      }

      // Ensure staff flag stays false in DB even if row previously had staff
      await supa
        .from("econ_members")
        .update({ staff: false, alliance_id: nationAllianceId })
        .eq("nation_id", nationId);

      const { data: protMem } = await supa
        .from("econ_members")
        .select("id")
        .eq("nation_id", nationId)
        .maybeSingle();
      if (protMem?.id) {
        try {
          const claim = await claimLocutusPendingForNation(nationId, protMem.id);
          if (claim.error) console.error("prot import claim:", claim.error);
        } catch (e) {
          console.error("prot import claim threw:", e);
        }
      }

      const __epoch = await getSessionEpoch(user.id);
      // Session staff bit must be false for prot users
      await setSession(user.id, false, __epoch);
      await recordLoginAttempt({ ip, discordId: user.id, success: true, reason: "ok_prot" });
      void logSecurityEvent({
        kind: "login_ok",
        ip,
        discordId: user.id,
        path: "/api/auth/callback",
        detail: { prot: nationAllianceId },
      });

      const response = NextResponse.redirect(new URL("/", origin));
      response.cookies.delete("econ_oauth");
      return response;
    }

    // ——— Evergreen / offshore path (existing behaviour) ———
    const inAllowedAlliance = true;
    if (!staffFromRoles && !isMember && !inAllowedAlliance) return fail("not_member");
    if (!staffFromRoles && !isMember && inAllowedAlliance) {
      console.log(
        "login: alliance member without Discord Member role — allowing",
        user.id,
        user.username,
        "nation",
        nation.id
      );
      isMember = true;
    }

    const staff = staffFromRoles;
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
        alliance_id: null, // Evergreen
        prot_gov: false,
        prot_leader: false,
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
