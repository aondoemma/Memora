import { useState } from "react";
import { ArrowLeft, FileText, ShieldCheck } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { LEGAL_SUPPORT_EMAIL, LegalContent, type LegalTab } from "./LegalContent";

interface LegalPageProps {
  initialTab: LegalTab;
}

export function LegalPage({ initialTab }: LegalPageProps) {
  const [tab, setTab] = useState<LegalTab>(initialTab);

  const switchTab = (next: LegalTab) => {
    setTab(next);
    const nextPath = next === "privacy" ? "/privacy" : "/terms";
    if (window.location.pathname !== nextPath) {
      window.history.replaceState({}, "", nextPath);
    }
    document.title = next === "privacy" ? "Privacy Policy — Memora" : "Terms of Service — Memora";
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

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-200 pb-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                {tab === "privacy" ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <FileText className="h-5 w-5" />
                )}
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-900">
                  {tab === "privacy" ? "Privacy Policy" : "Terms of Service"}
                </h1>
                <p className="text-xs text-zinc-500">Official legal documentation for Memora</p>
              </div>
            </div>

            <div className="grid grid-cols-2 rounded-xl bg-zinc-100 p-1 sm:w-[240px] shrink-0">
              <button
                type="button"
                onClick={() => switchTab("privacy")}
                className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  tab === "privacy"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => switchTab("terms")}
                className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  tab === "terms"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Terms of Service
              </button>
            </div>
          </div>

          <LegalContent tab={tab} />

          <div className="border-t border-zinc-200 pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
            <span>© 2027 Memora · Nigeria</span>
            <a
              href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
              className="text-blue-600 hover:underline font-medium"
            >
              {LEGAL_SUPPORT_EMAIL}
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
