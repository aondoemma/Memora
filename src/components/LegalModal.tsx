import { useState } from "react";
import { ExternalLink, FileText, ShieldCheck, X } from "lucide-react";
import { LegalContent, type LegalTab } from "./LegalContent";

export type { LegalTab };

interface LegalModalProps {
  open: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}

export function LegalModal({ open, initialTab = "privacy", onClose }: LegalModalProps) {
  const [tab, setTab] = useState<LegalTab>(initialTab);

  // Sync tab whenever opened with a specific tab
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevInitial, setPrevInitial] = useState(initialTab);
  if (open && (!prevOpen || initialTab !== prevInitial)) {
    setTab(initialTab);
    setPrevOpen(open);
    setPrevInitial(initialTab);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  if (!open) return null;

  const publicUrl = tab === "privacy" ? "/privacy" : "/terms";

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tab === "privacy" ? "Privacy Policy" : "Terms of Service"}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="h-1.5 w-10 rounded-full bg-zinc-300" />
        </div>

        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            {tab === "privacy" ? (
              <ShieldCheck className="h-5 w-5 text-blue-600" />
            ) : (
              <FileText className="h-5 w-5 text-blue-600" />
            )}
            <h2 className="text-base font-semibold text-zinc-900">
              {tab === "privacy" ? "Privacy Policy" : "Terms of Service"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal document"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 pt-3">
          <div className="grid grid-cols-2 rounded-xl bg-zinc-100 p-1">
            <button
              type="button"
              onClick={() => setTab("privacy")}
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
              onClick={() => setTab("terms")}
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

        <div className="overflow-y-auto px-5 py-4">
          <LegalContent tab={tab} />
        </div>

        <div className="border-t border-zinc-200 px-5 py-3 flex items-center justify-between gap-3 pb-safe">
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
          >
            Open standalone page
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
