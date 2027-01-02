import { useEffect, useState } from "react";
import {
  Check,
  CloudUpload,
  Film,
  FolderKanban,
  Globe,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { isNativeAndroidApp, PRO_PRICING, PUBLIC_WEB_HOST } from "../lib/plan";

const SCENE_DURATION_MS = 3800;
const SCENE_COUNT = 5;

const SCENE_LABELS = [
  "Intro",
  "5,000+ Cloud",
  "AI + Web Search",
  "Smart Albums & Export",
  "Memora Pro",
] as const;

interface ProPromoReelProps {
  onWebUpgrade?: () => void;
  compact?: boolean;
}

export function ProPromoReel({ onWebUpgrade, compact = false }: ProPromoReelProps) {
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [cloudCount, setCloudCount] = useState(100);
  const [exportPct, setExportPct] = useState(0);

  const isNative = isNativeAndroidApp();

  useEffect(() => {
    if (!playing) return;
    const tickMs = 50;
    const step = tickMs / SCENE_DURATION_MS;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + step;
        if (next >= 1) {
          setScene((s) => (s + 1) % SCENE_COUNT);
          return 0;
        }
        return next;
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [playing]);

  // Animate rising cloud counter during scene 1
  useEffect(() => {
    if (scene !== 1) return;
    setCloudCount(100);
    const start = Date.now();
    const timer = window.setInterval(() => {
      const ratio = Math.min(1, (Date.now() - start) / 2200);
      const eased = 1 - Math.pow(1 - ratio, 3);
      setCloudCount(Math.round(100 + eased * 4900));
      if (ratio >= 1) window.clearInterval(timer);
    }, 45);
    return () => window.clearInterval(timer);
  }, [scene]);

  // Animate video export ring during scene 3
  useEffect(() => {
    if (scene !== 3) return;
    setExportPct(0);
    const start = Date.now();
    const timer = window.setInterval(() => {
      const ratio = Math.min(1, (Date.now() - start) / 2400);
      const eased = 1 - Math.pow(1 - ratio, 2);
      setExportPct(Math.round(eased * 100));
      if (ratio >= 1) window.clearInterval(timer);
    }, 50);
    return () => window.clearInterval(timer);
  }, [scene]);

  const jumpTo = (idx: number) => {
    setScene(idx);
    setProgress(0);
  };

  const replay = () => {
    setScene(0);
    setProgress(0);
    setPlaying(true);
  };

  return (
    <div className="relative flex w-full flex-col overflow-hidden rounded-2xl border border-blue-500/25 bg-[#070B14] text-white shadow-lg select-none">
      {/* Ambient Animated Background Orbs */}
      <div
        className="reel-orb pointer-events-none absolute -left-10 -top-12 h-44 w-44 rounded-full bg-blue-600/35 blur-3xl"
      />
      <div
        className="reel-orb pointer-events-none absolute -bottom-14 -right-10 h-48 w-48 rounded-full bg-indigo-500/30 blur-3xl"
        style={{ animationDelay: "1.6s" }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.9) 1px, transparent 0)",
          backgroundSize: "20px 20px",
        }}
      />

      {/* Top Story-Style Timeline Bars + Label */}
      <div className="relative z-20 shrink-0 px-3 pt-2.5 pb-1">
        <div className="flex items-center gap-1.5">
          {SCENE_LABELS.map((label, idx) => {
            const widthPct = idx < scene ? 100 : idx === scene ? Math.round(progress * 100) : 0;
            return (
              <button
                key={label}
                type="button"
                onClick={() => jumpTo(idx)}
                aria-label={`Jump to ${label}`}
                className="group flex-1 py-1 cursor-pointer"
              >
                <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/25">
                  <div
                    className="h-full rounded-full bg-blue-400 transition-[width] duration-75"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-1 flex items-center justify-between px-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-blue-200/90">
            <Sparkles className="h-3 w-3 shrink-0" />
            Memora Pro Showcase
          </span>
          <span className="text-[10px] font-medium text-white/60 tabular-nums shrink-0">
            {scene + 1} / {SCENE_COUNT}
          </span>
        </div>
      </div>

      {/* Animated Scenes Stage */}
      <div
        key={scene}
        className={`relative z-10 flex flex-1 items-center justify-center overflow-hidden px-4 py-3 sm:px-6 ${
          compact ? "min-h-[176px]" : "min-h-[212px]"
        }`}
      >
        {scene === 0 && (
          <div className="flex flex-col items-center text-center reel-fade-up">
            <div className="relative mb-2.5">
              <div className="absolute -inset-2 rounded-2xl bg-blue-500/40 blur-lg animate-pulse" />
              <div className="relative rounded-2xl ring-2 ring-white/20">
                <BrandLogo size={compact ? 42 : 52} />
              </div>
            </div>
            <h3 className="text-lg sm:text-2xl font-bold tracking-tight text-white">
              Unlock Everything in Memora
            </h3>
            <p className="mt-1 max-w-xs text-[11px] sm:text-xs text-blue-100/80">
              Faster search, smarter albums, bigger backups, and video exports.
            </p>
          </div>
        )}

        {scene === 1 && (
          <div className="grid w-full max-w-md grid-cols-[1fr_auto] items-center gap-4 reel-fade-up">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/25 px-2.5 py-0.5 text-[10px] font-semibold text-blue-200">
                <CloudUpload className="h-3 w-3" />
                Cloud Backup
              </div>
              <p className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-white">
                {cloudCount.toLocaleString()}+
              </p>
              <p className="text-[11px] sm:text-xs text-blue-100/80">
                Photos backed up in crisp <span className="font-semibold text-white">Standard HD</span> previews.
              </p>
            </div>
            <div className="relative h-24 w-24 shrink-0 sm:h-28 sm:w-28">
              <div
                className="reel-float absolute left-1 top-2 h-14 w-14 rounded-xl bg-gradient-to-br from-amber-400 to-rose-500 shadow-lg ring-1 ring-white/25"
                style={{ ["--reel-rot" as string]: "-8deg" }}
              />
              <div
                className="reel-float absolute right-0 top-0 h-14 w-14 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 shadow-lg ring-1 ring-white/25"
                style={{ ["--reel-rot" as string]: "9deg", animationDelay: "0.4s" }}
              />
              <div
                className="reel-float absolute bottom-0 left-5 h-14 w-16 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-lg ring-1 ring-white/25 flex items-center justify-center"
                style={{ ["--reel-rot" as string]: "2deg", animationDelay: "0.8s" }}
              >
                <Check className="h-5 w-5 text-white" />
              </div>
            </div>
          </div>
        )}

        {scene === 2 && (
          <div className="w-full max-w-md space-y-2.5 reel-fade-up">
            <div className="flex min-w-0 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2 backdrop-blur-sm">
              <Search className="h-4 w-4 text-blue-300 shrink-0" />
              <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap text-xs sm:text-sm font-medium text-white">
                <span
                  className="inline-block max-w-full overflow-hidden border-r-2 border-blue-400 pr-1"
                  style={{ animation: "memoraReelTyping 1.6s steps(24) both" }}
                >
                  Golden hour by the beach
                </span>
              </div>
              <Globe className="ml-auto h-3.5 w-3.5 text-cyan-300 shrink-0 animate-pulse" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                "from-orange-400 to-pink-500",
                "from-amber-300 to-orange-500",
                "from-sky-400 to-indigo-600",
              ].map((grad, i) => (
                <div
                  key={grad}
                  className={`reel-pop-in h-14 sm:h-16 rounded-xl bg-gradient-to-br ${grad} p-2 ring-1 ring-white/20 flex items-end`}
                  style={{ animationDelay: `${0.55 + i * 0.18}s` }}
                >
                  <span className="h-1.5 w-2/3 rounded-full bg-white/75" />
                </div>
              ))}
            </div>
            <p className="text-center text-[11px] sm:text-xs text-blue-100/85 leading-snug">
              Unlimited AI tags · Ask Memora Web Search · Cloud Chat Sync
            </p>
          </div>
        )}

        {scene === 3 && (
          <div className="grid w-full max-w-md grid-cols-2 gap-3 reel-fade-up">
            <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-200">
                <FolderKanban className="h-3.5 w-3.5" />
                Smart Organize
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {["bg-blue-400/70", "bg-violet-400/70", "bg-emerald-400/70", "bg-amber-400/70"].map(
                  (c, idx) => (
                    <div
                      key={c}
                      className={`reel-pop-in h-8 rounded-lg ${c}`}
                      style={{ animationDelay: `${idx * 0.12}s` }}
                    />
                  )
                )}
              </div>
              <p className="text-[10px] text-white/75">Auto-grouped themed albums</p>
            </div>

            <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm flex flex-col justify-between">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-200">
                <Film className="h-3.5 w-3.5" />
                Video Export
              </div>
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-white/75">Rendering clip</span>
                  <span className="font-bold tabular-nums text-white">{exportPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-400 to-cyan-300 transition-[width] duration-75"
                    style={{ width: `${exportPct}%` }}
                  />
                </div>
              </div>
              <p className="text-[10px] text-white/75">Export trimmed &amp; filtered clips</p>
            </div>
          </div>
        )}

        {scene === 4 && (
          <div className="flex flex-col items-center text-center reel-fade-up space-y-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-blue-100">
              <Sparkles className="h-3 w-3" />
              Memora Pro
            </span>
            <p className="text-xl sm:text-3xl font-bold tracking-tight text-white tabular-nums">
              {PRO_PRICING.monthlyAmount}
              <span className="text-sm font-normal text-blue-200">/mo</span>
              <span className="mx-2 text-white/30">·</span>
              {PRO_PRICING.yearlyAmount}
              <span className="text-sm font-normal text-blue-200">/yr</span>
            </p>
            <p className="text-[11px] text-blue-100/80">
              Save 30% on yearly · Cancel anytime
            </p>
            {isNative ? (
              <div className="mt-1 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-blue-100">
                Available on the web: <span className="text-white font-semibold">{PUBLIC_WEB_HOST}</span>
              </div>
            ) : (
              onWebUpgrade && (
                <button
                  type="button"
                  onClick={onWebUpgrade}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-blue-500 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-400 cursor-pointer shadow-lg shadow-blue-600/30"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Continue to Pro
                </button>
              )
            )}
          </div>
        )}
      </div>

      {/* Bottom Video Controls Bar */}
      <div className="relative z-20 shrink-0 flex items-center justify-between px-3.5 pt-1 pb-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pause showcase" : "Play showcase"}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={replay}
            aria-label="Replay showcase"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <span className="ml-1 text-[10px] font-medium text-white/75 truncate max-w-[140px]">
            {SCENE_LABELS[scene]}
          </span>
        </div>

        <button
          type="button"
          onClick={() => jumpTo((scene + 1) % SCENE_COUNT)}
          className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-medium text-white/90 hover:bg-white/25 cursor-pointer"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
