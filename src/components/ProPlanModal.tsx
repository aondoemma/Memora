import { useState } from "react";
import { Check, ExternalLink, Lock, Sparkles, X } from "lucide-react";
import { LEGAL_SUPPORT_EMAIL } from "./LegalContent";
import { ProPromoReel } from "./ProPromoReel";
import {
  isNativeAndroidApp,
  PLAN_LIMITS,
  PRO_PRICING,
  PRO_REASON_COPY,
  PUBLIC_UPGRADE_URL,
  PUBLIC_WEB_HOST,
  type DailyUsage,
  type PlanTier,
  type ProFeatureKey,
} from "../lib/plan";

interface ProPlanModalProps {
  open: boolean;
  reason: ProFeatureKey;
  plan: PlanTier;
  usage: DailyUsage;
  cloudPhotoCount: number;
  onClose: () => void;
}

const COMPARE_ROWS = [
  { label: "Cloud photo backup", free: "100 photos", pro: "5,000 photos" },
  { label: "Cloud preview quality", free: "Compact", pro: "Standard (HD)" },
  { label: "AI scene tagging", free: "15 / day", pro: "Unlimited" },
  { label: "Ask Memora chat", free: "10 / day (local)", pro: "Unlimited + sync" },
  { label: "Web Search mode", free: "Locked", pro: "Included" },
  { label: "Smart Organize albums", free: "Locked", pro: "Included" },
  { label: "Batch photo re-indexing", free: "Locked", pro: "Included" },
  { label: "Edited video clip exports", free: "Locked", pro: "Included" },
] as const;

export function ProPlanModal({
  open,
  reason,
  plan,
  usage,
  cloudPhotoCount,
  onClose,
}: ProPlanModalProps) {
  const [cycle, setCycle] = useState<"yearly" | "monthly">("yearly");
  const isNative = isNativeAndroidApp();

  if (!open) return null;

  const copy = PRO_REASON_COPY[reason] ?? PRO_REASON_COPY.general;
  const freeLimits = PLAN_LIMITS.free;

  const goToWebUpgrade = () => {
    window.location.href = `/upgrade?cycle=${cycle}`;
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Memora Pro Plan"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="h-1.5 w-10 rounded-full bg-zinc-300" />
        </div>

        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-3.5">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 mb-1">
              <Sparkles className="h-3 w-3" />
              Memora Pro
            </div>
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-900">
              {copy.title}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600 leading-relaxed">{copy.detail}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plan modal"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {/* Real YouTube-Ad-Style Animated Showcase Reel */}
          <ProPromoReel onWebUpgrade={isNative ? undefined : goToWebUpgrade} compact />

          {/* Pricing Selector */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setCycle("monthly")}
              className={`rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                cycle === "monthly"
                  ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                  : "border-zinc-200 bg-zinc-50 hover:bg-zinc-100"
              }`}
            >
              <p className="text-xs font-medium text-zinc-600">Monthly</p>
              <p className="mt-1 text-xl font-semibold text-zinc-900 tabular-nums">
                {PRO_PRICING.monthlyAmount}
                <span className="text-xs font-normal text-zinc-500">/mo</span>
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500">Cancel anytime</p>
            </button>

            <button
              type="button"
              onClick={() => setCycle("yearly")}
              className={`relative rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                cycle === "yearly"
                  ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                  : "border-zinc-200 bg-zinc-50 hover:bg-zinc-100"
              }`}
            >
              <span className="absolute right-2.5 top-2.5 rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {PRO_PRICING.savingsBadge}
              </span>
              <p className="text-xs font-medium text-zinc-600">Yearly</p>
              <p className="mt-1 text-xl font-semibold text-zinc-900 tabular-nums">
                {PRO_PRICING.yearlyAmount}
                <span className="text-xs font-normal text-zinc-500">/yr</span>
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500">{PRO_PRICING.yearlyPerMonth}</p>
            </button>
          </div>

          {/* Current Usage Summary */}
          {plan === "free" && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Your Free Plan Usage
              </p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-white border border-zinc-200/80 py-2 px-1">
                  <p className="text-sm font-semibold text-zinc-900 tabular-nums">
                    {Math.min(usage.aiTags, freeLimits.aiTagsPerDay)}/{freeLimits.aiTagsPerDay}
                  </p>
                  <p className="text-[10px] text-zinc-500">AI tags today</p>
                </div>
                <div className="rounded-lg bg-white border border-zinc-200/80 py-2 px-1">
                  <p className="text-sm font-semibold text-zinc-900 tabular-nums">
                    {Math.min(usage.askMessages, freeLimits.askMessagesPerDay)}/
                    {freeLimits.askMessagesPerDay}
                  </p>
                  <p className="text-[10px] text-zinc-500">Ask today</p>
                </div>
                <div className="rounded-lg bg-white border border-zinc-200/80 py-2 px-1">
                  <p className="text-sm font-semibold text-zinc-900 tabular-nums">
                    {Math.min(cloudPhotoCount, freeLimits.cloudPhotosMax)}/
                    {freeLimits.cloudPhotosMax}
                  </p>
                  <p className="text-[10px] text-zinc-500">Cloud photos</p>
                </div>
              </div>
            </div>
          )}

          {/* Comparison Table */}
          <div className="rounded-2xl border border-zinc-200 overflow-hidden">
            <div className="grid grid-cols-[1.4fr_0.9fr_1fr] bg-zinc-50 border-b border-zinc-200 px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <span>Feature</span>
              <span>Free</span>
              <span className="text-blue-600">Pro</span>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {COMPARE_ROWS.map((row) => {
                const locked = row.free === "Locked";
                return (
                  <div
                    key={row.label}
                    className="grid grid-cols-[1.4fr_0.9fr_1fr] items-center gap-1 px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-medium text-zinc-800">{row.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        locked ? "text-zinc-400" : "text-zinc-600"
                      }`}
                    >
                      {locked && <Lock className="h-3 w-3 shrink-0" />}
                      {row.free}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      {row.pro}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Native-Safe Notice vs Web Paystack Checkout Info */}
          <div className="rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/50 px-3.5 py-3 text-xs text-blue-950 dark:text-blue-100 leading-relaxed break-words">
            {isNative ? (
              <>
                <strong className="font-semibold text-blue-950 dark:text-white">
                  Want Memora Pro?
                </strong>{" "}
                This free Galaxy Store edition keeps all Pro tools locked. Learn more about Memora
                Pro ({PRO_PRICING.monthlyLabel} or {PRO_PRICING.yearlyLabel}) on the web at{" "}
                <span className="font-semibold text-blue-700 dark:text-blue-300">
                  {PUBLIC_WEB_HOST}
                </span>
                . Questions?{" "}
                <a
                  href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
                  className="underline font-semibold text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-200"
                >
                  {LEGAL_SUPPORT_EMAIL}
                </a>
              </>
            ) : (
              <>
                <strong className="font-semibold text-blue-950 dark:text-white">
                  Web checkout via Paystack:
                </strong>{" "}
                Upgrade online at{" "}
                <span className="font-semibold text-blue-700 dark:text-blue-300">
                  {PUBLIC_UPGRADE_URL.replace("https://", "")}
                </span>{" "}
                ({cycle === "yearly" ? PRO_PRICING.yearlyLabel : PRO_PRICING.monthlyLabel}). Cancel
                anytime; refunds follow our published Terms. Questions?{" "}
                <a
                  href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
                  className="underline font-semibold text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-200"
                >
                  {LEGAL_SUPPORT_EMAIL}
                </a>
              </>
            )}
          </div>
        </div>

        <div className="border-t border-zinc-200 px-5 py-3 flex items-center justify-between gap-2 pb-safe">
          <a
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-zinc-500 hover:text-zinc-800 underline underline-offset-2"
          >
            Terms
          </a>
          <div className="flex items-center gap-2">
            {!isNative && (
              <button
                type="button"
                onClick={goToWebUpgrade}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Continue on Web
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`min-h-[42px] rounded-xl px-4 text-sm font-medium cursor-pointer ${
                isNative
                  ? "bg-blue-600 text-white hover:bg-blue-700"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              {isNative ? "Got it" : "Close"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
