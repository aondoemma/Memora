import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { LEGAL_SUPPORT_EMAIL } from "./LegalContent";
import { ProPromoReel } from "./ProPromoReel";
import { PRO_PRICING } from "../lib/plan";

interface PaystackStatus {
  configured: boolean;
  monthlyPlanReady: boolean;
  yearlyPlanReady: boolean;
}

export function UpgradePage() {
  const initialCycle =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("cycle") === "monthly"
      ? "monthly"
      : "yearly";

  const [cycle, setCycle] = useState<"monthly" | "yearly">(initialCycle);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<PaystackStatus | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifyState, setVerifyState] = useState<"idle" | "checking" | "verified" | "failed">("idle");
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Memora Pro — Upgrade on the Web";
    fetch("/api/paystack/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PaystackStatus | null) => {
        if (data) setStatus(data);
      })
      .catch(() => {
        setStatus({ configured: false, monthlyPlanReady: false, yearlyPlanReady: false });
      });

    const params = new URLSearchParams(window.location.search);
    const ref = params.get("reference") || params.get("trxref");
    if (ref) {
      setVerifyState("checking");
      fetch("/api/paystack/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: ref }),
      })
        .then(async (res) => {
          const data = (await res.json()) as { verified?: boolean; message?: string; error?: string };
          if (res.ok && data.verified) {
            setVerifyState("verified");
            setVerifyMessage(
              data.message || "Payment verified! Support will confirm your Pro status if needed."
            );
          } else {
            setVerifyState("failed");
            setVerifyMessage(data.error || data.message || "Could not verify payment.");
          }
        })
        .catch(() => {
          setVerifyState("failed");
          setVerifyMessage("Network error while verifying payment.");
        });
    }
  }, []);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Please enter the email address connected to your Memora account.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/paystack/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, cycle }),
      });
      const data = (await res.json()) as { authorizationUrl?: string; error?: string };
      if (!res.ok || !data.authorizationUrl) {
        setError(
          data.error || "Online checkout is not live yet. Please check back once Paystack is connected."
        );
        return;
      }
      window.location.href = data.authorizationUrl;
    } catch {
      setError("Could not reach checkout right now. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F8] text-zinc-900 flex flex-col">
      <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="/" className="inline-flex items-center gap-2 text-zinc-900 hover:opacity-85">
            <BrandLogo size={26} withWordmark />
          </a>
          <a
            href="/"
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Open Memora
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            <Sparkles className="h-3.5 w-3.5" />
            Memora Pro on the Web
          </span>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-zinc-900">
            Keep every memory sharp, searchable &amp; backed up
          </h1>
          <p className="mx-auto max-w-xl text-sm text-zinc-600">
            Upgrade safely on the web via Paystack — payouts settle directly to Memora in Nigeria.
            Cancel anytime.
          </p>
        </div>

        {/* Full Animated Promo Reel */}
        <ProPromoReel />

        {verifyState !== "idle" && (
          <div
            className={`rounded-2xl border p-4 text-sm flex items-start gap-2.5 ${
              verifyState === "verified"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : verifyState === "failed"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-blue-200 bg-blue-50 text-blue-900"
            }`}
          >
            {verifyState === "checking" && <Loader2 className="h-4 w-4 animate-spin mt-0.5 shrink-0" />}
            {verifyState === "verified" && <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />}
            {verifyState === "failed" && <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />}
            <span className="text-xs leading-relaxed">
              {verifyState === "checking" ? "Verifying your Paystack payment..." : verifyMessage}
            </span>
          </div>
        )}

        {/* Checkout Card */}
        <form
          onSubmit={handleCheckout}
          className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setCycle("monthly")}
              className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                cycle === "monthly"
                  ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                  : "border-zinc-200 bg-zinc-50 hover:bg-zinc-100"
              }`}
            >
              <p className="text-xs font-medium text-zinc-600">Monthly Plan</p>
              <p className="mt-1 text-2xl font-bold text-zinc-900 tabular-nums">
                {PRO_PRICING.monthlyAmount}
                <span className="text-xs font-normal text-zinc-500"> / month</span>
              </p>
              <p className="mt-1 text-xs text-zinc-500">Flexible billing · Cancel anytime</p>
            </button>

            <button
              type="button"
              onClick={() => setCycle("yearly")}
              className={`relative rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                cycle === "yearly"
                  ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                  : "border-zinc-200 bg-zinc-50 hover:bg-zinc-100"
              }`}
            >
              <span className="absolute right-3 top-3 rounded-md bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                {PRO_PRICING.savingsBadge}
              </span>
              <p className="text-xs font-medium text-zinc-600">Yearly Plan</p>
              <p className="mt-1 text-2xl font-bold text-zinc-900 tabular-nums">
                {PRO_PRICING.yearlyAmount}
                <span className="text-xs font-normal text-zinc-500"> / year</span>
              </p>
              <p className="mt-1 text-xs text-zinc-500">Just {PRO_PRICING.yearlyPerMonth} billed yearly</p>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-zinc-700">
            {[
              "5,000+ cloud photo backups (Standard HD)",
              "Unlimited AI scene tagging daily",
              "Unlimited Ask Memora + cloud chat sync",
              "Live Web Search mode in Ask Memora",
              "Smart Organize themed auto-albums",
              "Batch re-indexing & video clip exports",
            ].map((item) => (
              <div key={item} className="flex items-center gap-2">
                <Check className="h-4 w-4 text-blue-600 shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="upgrade-email" className="block text-xs font-medium text-zinc-700">
              Your Memora account email
            </label>
            <input
              id="upgrade-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          {status && !status.configured && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed flex items-start gap-2">
              <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                <strong>Paystack checkout is ready to connect:</strong> No payment is charged right
                now. Live billing activates once <code>PAYSTACK_SECRET_KEY</code> is added on the
                server.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || (status !== null && !status.configured)}
            className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Opening Paystack...
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" />
                {status && !status.configured
                  ? "Checkout activating soon"
                  : `Continue to Paystack (${cycle === "yearly" ? PRO_PRICING.yearlyAmount : PRO_PRICING.monthlyAmount})`}
              </>
            )}
          </button>

          <p className="text-center text-[11px] text-zinc-500">
            Secure payment processing via Paystack ·{" "}
            <a href="/terms" className="underline hover:text-zinc-800">
              Terms
            </a>{" "}
            ·{" "}
            <a href="/privacy" className="underline hover:text-zinc-800">
              Privacy
            </a>{" "}
            ·{" "}
            <a href={`mailto:${LEGAL_SUPPORT_EMAIL}`} className="underline hover:text-zinc-800">
              {LEGAL_SUPPORT_EMAIL}
            </a>
          </p>
        </form>
      </main>
    </div>
  );
}
