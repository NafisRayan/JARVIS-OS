import Image from "next/image";
import { cn } from "@/lib/cn";
import { Clocks } from "./Clocks";
import { SoundToggle } from "./SoundToggle";

type Props = {
  visible: boolean;
  soundOn: boolean;
  onToggleSound: () => void;
  onTalk: () => void;
};

/** Tools-view header: logo, sound toggle, tagline, clocks, "Let's Talk". */
export function TopChrome({ visible, soundOn, onToggleSound, onTalk }: Props) {
  return (
    <header
      inert={!visible}
      className={cn(
        "fixed inset-x-0 top-0 z-40 flex items-center gap-4 px-4 pt-[max(14px,env(safe-area-inset-top))] pb-3",
        "transition-opacity duration-450 ease-os sm:gap-[22px] sm:px-6 sm:pt-4 2xl:px-11 2xl:pt-7",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      {/* Top fade so the chrome reads over the moving grid. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[260px] bg-linear-to-b from-os-bg/80 via-os-bg/40 to-transparent"
      />

      <a href="#/tools" aria-label="JARVIS home" className="block shrink-0 mix-blend-screen">
        <Image
          src="/os/logo.png"
          alt="JARVIS"
          width={64}
          height={106}
          priority
          // Auth-gated asset: the image optimizer fetches without the session cookie.
          unoptimized
          className="h-[60px] w-auto sm:h-[72px] 2xl:h-[104px]"
        />
      </a>

      <SoundToggle on={soundOn} onToggle={onToggleSound} />

      <p className="hidden max-w-[230px] font-os-mono text-[13.5px] leading-[1.28] font-semibold tracking-[0.02em] xl:block">
        JARVIS IS A PERSONAL AI THAT LISTENS, RESEARCHES AND ACTS FOR YOU.
      </p>

      <Clocks className="ml-auto hidden lg:flex" />

      <a
        href="#/data"
        className="shrink-0 rounded-full border border-os-bright/30 px-5 py-3 font-os-mono text-[13px] font-semibold tracking-[0.08em] text-os-bright transition-colors duration-250 ease-os hover:border-os-bright/70 sm:px-6 sm:py-3.5 2xl:px-[30px] 2xl:py-[21px] 2xl:text-[15px]"
      >
        DATA
      </a>
      <button
        type="button"
        onClick={onTalk}
        className="ml-auto shrink-0 rounded-full bg-os-bright px-5 py-3 text-sm font-medium tracking-[-0.01em] text-os-ink transition-transform duration-250 ease-os hover:scale-105 sm:px-6 sm:py-3.5 sm:text-[15px] lg:ml-0 2xl:px-[30px] 2xl:py-[21px] 2xl:text-[17px]"
      >
        Let&apos;s Talk
      </button>
    </header>
  );
}
