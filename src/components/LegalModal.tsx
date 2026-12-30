import { useState } from "react";
import { FileText, ShieldCheck, X } from "lucide-react";

export type LegalTab = "privacy" | "terms";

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

        <div className="overflow-y-auto px-5 py-4 space-y-4 text-sm text-zinc-600 leading-relaxed">
          <p className="text-xs text-zinc-500">Last updated: December 2026 · Memora App</p>

          {tab === "privacy" ? (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">1. Information We Collect</h3>
                <p>
                  When you create a Memora account using Google, Apple, or email and password, we store your account ID, display name, email address, and optional profile photo URL strictly for authentication and personalizing your account.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">2. Photos &amp; Scene Indexing</h3>
                <p>
                  Your photos are saved locally on your device for fast offline access. When scene tagging is enabled, a downscaled temporary preview is analyzed to generate searchable descriptions, tags, categories, mood labels, and colors so you can find photos by describing them.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">3. Cross-Device Cloud Sync</h3>
                <p>
                  When your email is verified and cloud sync is active, Memora stores your albums, favorites, scene search index, and compact JPEG previews (up to ~960px or ~640px depending on your backup setting) in your private, owner-only database space. Other users cannot view, search, or list your photos or account details.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">4. Voice &amp; Search Features</h3>
                <p>
                  If you tap the microphone button for voice search or Ask Memora, audio is processed by your browser&apos;s speech recognition service solely to convert your request into text.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">5. Your Controls &amp; Deletion</h3>
                <p>
                  You can disable automatic scene tagging, pause cloud sync, export your scene metadata index, clear search history, or delete individual photos and albums at any time. Deleting a photo removes both its local copy and its synced cloud records.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">6. Data Sharing</h3>
                <p>
                  Memora does not sell your personal information, photos, or viewing habits to advertisers or third-party data brokers.
                </p>
              </section>

              <p className="text-xs text-zinc-500 border-t border-zinc-200 pt-3">
                Note for publishers: Before submitting to Google Play or the App Store, customize this policy with your official support email address, business name, and any region-specific legal disclosures (such as GDPR or CCPA).
              </p>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">1. Acceptance of Terms</h3>
                <p>
                  By creating an account or using Memora, you agree to these Terms of Service and our Privacy Policy. If you do not agree, please do not use the application.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">2. Your Content &amp; Ownership</h3>
                <p>
                  You retain full ownership of every photo, title, note, and album you upload or create in Memora. You grant Memora only the limited technical permission needed to store, resize, organize, and display your content back to you across your signed-in devices.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">3. Account Security</h3>
                <p>
                  You are responsible for keeping your login credentials secure and for activity occurring under your account. Do not share your password or attempt to access another user&apos;s private library.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">4. Acceptable Use</h3>
                <p>
                  You agree not to upload unlawful, harmful, or infringing content, abuse automated scene-indexing endpoints, or attempt to bypass security or storage limits.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">5. Availability &amp; Backups</h3>
                <p>
                  Cloud backups in Memora currently store compact previews for convenient multi-device browsing and are not a substitute for archiving full-resolution originals. We recommend keeping independent copies of irreplaceable photos.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-zinc-900">6. Changes &amp; Termination</h3>
                <p>
                  We may update features or these terms from time to time. Continued use after updates take effect constitutes acceptance of the revised terms. You may stop using Memora and sign out at any time.
                </p>
              </section>

              <p className="text-xs text-zinc-500 border-t border-zinc-200 pt-3">
                Note for publishers: Review these template terms with qualified counsel before publishing broadly.
              </p>
            </>
          )}
        </div>

        <div className="border-t border-zinc-200 px-5 py-3 flex justify-end pb-safe">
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
