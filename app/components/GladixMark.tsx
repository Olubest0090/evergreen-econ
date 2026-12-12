import Image from "next/image";

type Props = {
  /** "login" = larger on sign-in; "footer" = compact under content; "credits" = home card strip */
  variant?: "login" | "footer" | "credits";
};

/**
 * Gladix Technologies trademark placement (sponsorship).
 */
export default function GladixMark({ variant = "footer" }: Props) {
  const isLogin = variant === "login";
  const isCredits = variant === "credits";

  return (
    <div
      className={
        isLogin
          ? "mt-2 flex flex-col items-center gap-2"
          : isCredits
            ? "flex flex-col items-center gap-2 text-center"
            : "flex flex-col items-center gap-1.5 py-3 text-center"
      }
      aria-label="Sponsored by Gladix Technologies"
    >
      <Image
        src="/gladix-logo.png"
        alt="Gladix Technologies"
        width={isLogin ? 200 : 140}
        height={isLogin ? 67 : 47}
        className={
          isLogin
            ? "h-auto w-[min(200px,70vw)] object-contain opacity-95"
            : "h-auto w-[min(140px,55vw)] object-contain opacity-90"
        }
      />
      <p
        className={
          isLogin
            ? "text-[11px] tracking-wide text-[var(--muted)]"
            : "text-[10px] tracking-wide text-[var(--muted)]"
        }
      >
        {isLogin ? (
          <>
            Sponsored by <span className="font-medium text-[var(--text)]">Gladix Technologies</span>
          </>
        ) : isCredits ? (
          <>
            Evergreen Econ is proudly supported by{" "}
            <span className="font-medium text-[var(--text)]">Gladix Technologies</span>
          </>
        ) : (
          <>
            Sponsored by <span className="font-medium text-[var(--text)]">Gladix Technologies</span>
          </>
        )}
      </p>
    </div>
  );
}
