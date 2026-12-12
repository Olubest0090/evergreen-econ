import LanguagePicker from "@/app/components/LanguagePicker";
import GladixMark from "@/app/components/GladixMark";

const MESSAGES: Record<string, string> = {
  state: "That sign-in expired. Please try again.",
  discord: "Discord didn't accept the sign-in. Please try again.",
  setup: "The site isn't fully set up yet. Tell an econ staff member.",
  not_in_server:
    "Discord could not confirm you are in the Evergreen server. Open the Evergreen Discord, stay online there, then try Log in with Discord again. If it keeps failing, ask econ staff to check the server (guild) ID on the site.",
  no_nation:
    "No nation found in Evergreen or the offshore alliance matching your Discord name. Set Discord on your nation page exactly.",
  ambiguous: "More than one nation uses your Discord name. Ask an econ staff member to help.",
  not_in_alliance:
    "Your nation is still an applicant in Evergreen. Try again once you are accepted.",
  not_member:
    "You need the Member role in the Evergreen Discord server, or a nation in Evergreen / the offshore alliance with Discord linked.",
  suspended: "Your account is frozen. Contact econ staff.",
  server: "Something went wrong on our side. Please try again in a minute.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const message = error ? MESSAGES[error] || MESSAGES.server : "";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-4">
      <div className="card w-full max-w-md p-6 text-center">
        <p className="text-2xl font-bold">
          <span className="grad-text">Evergreen</span> Econ
        </p>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Bank, warchest and requests for alliance members
        </p>

        {message && (
          <p className="mt-5 rounded-xl border border-[var(--border)] bg-black/20 p-3 text-left text-sm text-[var(--danger)]">
            {message}
          </p>
        )}

        <a href="/api/auth/discord" className="btn mt-6 w-full">
          Log in with Discord
        </a>
        <p className="mt-4 text-xs text-[var(--muted)]">
          We match your Discord name with the one set on your Politics &amp; War nation, so make
          sure it is filled in.
        </p>
        <p className="mt-3 text-xs text-[var(--muted)]">
          By signing in you agree to how we handle data in the{" "}
          <a href="/privacy" className="underline text-[var(--accent)]">
            Privacy Policy
          </a>
          .
        </p>

        <div className="mt-6 border-t border-[var(--border)] pt-5">
          <GladixMark variant="login" />
        </div>
      </div>

      <LanguagePicker />

      <p className="text-[10px] text-[var(--muted)]">
        <a href="/privacy" className="underline">
          Privacy Policy
        </a>
      </p>
    </main>
  );
}
