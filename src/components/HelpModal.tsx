import {
  Bell,
  Cloud,
  FileText,
  HelpCircle,
  Mail,
  MessageSquare,
  Search,
  ShieldCheck,
  Sparkles,
  Smartphone,
  X,
} from "lucide-react";
import { usePlan } from "../contexts/PlanContext";
import type { LegalTab } from "./LegalModal";

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
  onOpenLegal: (tab: LegalTab) => void;
}

const QUICK_TIPS = [
  {
    icon: Smartphone,
    title: "Quick actions & navigation",
    body: "Long-press any photo or album to open quick options like Favorite, Add to Album, Share, or Delete. On touch screens, swipe left or right to switch tabs.",
  },
  {
    icon: Search,
    title: "Find photos by scene",
    body: "Describe lighting, setting, mood, or objects in Search — like “golden hour beach” or “indoor coffee” — instead of guessing filenames.",
  },
  {
    icon: MessageSquare,
    title: "Ask Memora",
    body: "Chat with your library in the Ask tab. Memora Pro adds live Web Search and shows when it connects to the web to gather info.",
  },
  {
    icon: Cloud,
    title: "Cloud sync & backups",
    body: "Sign in with a verified email to mirror your photos, favorites, and albums safely across devices. Manage backup quality and manual sync inside Settings.",
  },
  {
    icon: Bell,
    title: "Notifications",
    body: "Enable alerts in Settings to get notified when Ask Memora replies after you leave the app, when backups complete, or when new media auto-saves.",
  },
];

export function HelpModal({ open, onClose, onOpenLegal }: HelpModalProps) {
  const { isPro, openProModal } = usePlan();

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Help & Support"
        data-no-swipe="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="h-1.5 w-10 rounded-full bg-zinc-300" />
        </div>

        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-base font-semibold text-zinc-900">Help &amp; Support</h2>
              <p className="text-xs text-zinc-500">Quick answers, guides &amp; contact</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-5">
          <div className="space-y-3">
            {QUICK_TIPS.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="flex items-start gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3.5"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-zinc-900">{title}</p>
                  <p className="mt-0.5 text-xs text-zinc-600 leading-relaxed">{body}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2.5">
            <p className="text-sm font-semibold text-zinc-900">Need a hand?</p>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Reach out anytime for account help, billing questions, or bug reports.
            </p>
            <a
              href="mailto:supportmemora@gmail.com?subject=Memora%20Help%20Request"
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              <Mail className="h-4 w-4" />
              Email supportmemora@gmail.com
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-200/80">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLegal("privacy");
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-zinc-500" />
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLegal("terms");
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-zinc-500" />
              Terms of Service
            </button>
            {!isPro && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openProModal("general");
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Memora Pro
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
