import { useEffect, useState } from "react";
import { Play, Sparkles, X } from "lucide-react";
import { usePlan } from "../contexts/PlanContext";
import { dismissProBanner, isProBannerDismissed } from "../lib/plan";

const ROTATING_LINES = [
  "5,000+ cloud photos & crisp HD backups",
  "Unlimited AI tagging & Web Search",
  "Smart Organize albums & video clip exports",
];

export function ProMiniBanner() {
  const { isPro, openProModal } = usePlan();
  const [dismissed, setDismissed] = useState<boolean>(() => isProBannerDismissed());
  const [lineIdx, setLineIdx] = useState(0);

  useEffect(() => {
    if (isPro || dismissed) return;
    const timer = window.setInterval(() => {
      setLineIdx((i) => (i + 1) % ROTATING_LINES.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [isPro, dismissed]);

  if (isPro || dismissed) return null;

  return (
    <div className="relative flex items-center gap-2.5 sm:gap-3 overflow-hidden rounded-2xl border border-blue-200/80 bg-gradient-to-r from-[#0B142C] via-[#10204A] to-[#17306E] p-2.5 sm:p-3 text-white shadow-sm">
      {/* Subtle animated light sweep */}
      <div className="reel-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent" />

      {/* Mini Animated Play Thumbnail */}
      <button
        type="button"
        onClick={() => openProModal("general")}
        aria-label="Watch Memora Pro showcase"
        className="relative flex h-10 w-10 sm:h-11 sm:w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-blue-500/30 ring-1 ring-white/25 hover:bg-blue-500/40 cursor-pointer"
      >
        <div className="absolute inset-0 bg-gradient-to-br from-blue-400/40 to-indigo-600/50" />
        <Play className="relative h-4 w-4 fill-white text-white ml-0.5" />
      </button>

      <div className="min-w-0 flex-1">
        <p className="inline-flex max-w-full items-center gap-1 whitespace-nowrap truncate text-[10px] font-semibold uppercase tracking-wider text-blue-200">
          <Sparkles className="h-3 w-3 shrink-0" />
          <span className="truncate">Memora Pro</span>
        </p>
        <p
          key={lineIdx}
          className="truncate text-xs sm:text-sm font-medium text-white reel-fade-up"
        >
          {ROTATING_LINES[lineIdx]}
        </p>
      </div>

      <div className="relative z-10 flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => openProModal("general")}
          className="min-h-[34px] rounded-lg bg-blue-500 px-2.5 sm:px-3 text-xs font-semibold text-white hover:bg-blue-400 cursor-pointer whitespace-nowrap"
        >
          Watch
        </button>
        <button
          type="button"
          onClick={() => {
            dismissProBanner();
            setDismissed(true);
          }}
          aria-label="Dismiss Memora Pro preview"
          className="min-h-[34px] min-w-[28px] inline-flex items-center justify-center rounded-lg text-white/65 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
