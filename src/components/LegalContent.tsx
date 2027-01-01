export type LegalTab = "privacy" | "terms";

export const LEGAL_EFFECTIVE_DATE = "January 1, 2027";
export const LEGAL_COMPANY_NAME = "Memora";
export const LEGAL_SUPPORT_EMAIL = "supportmemora@gmail.com";
export const LEGAL_COUNTRY = "Nigeria";
export const LEGAL_MIN_AGE = "13+";
export const LEGAL_DELETION_TIMELINE = "within 7 business days";

export function LegalContent({ tab }: { tab: LegalTab }) {
  return (
    <div className="space-y-4 text-sm text-zinc-600 leading-relaxed">
      <p className="text-xs text-zinc-500">
        Effective date: {LEGAL_EFFECTIVE_DATE} · {LEGAL_COMPANY_NAME} · Contact:{" "}
        <a
          href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
          className="text-blue-600 hover:underline font-medium"
        >
          {LEGAL_SUPPORT_EMAIL}
        </a>
      </p>

      {tab === "privacy" ? (
        <>
          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">1. Who We Are</h3>
            <p>
              This Privacy Policy explains how {LEGAL_COMPANY_NAME} collects, uses, stores, and
              protects your personal information when you use the Memora web app and Android app.
              Memora operates from {LEGAL_COUNTRY} and processes personal data in accordance with
              the Nigeria Data Protection Act (NDPA) 2023 and applicable privacy standards.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">2. Information We Collect</h3>
            <p>
              When you sign in with Google, Apple, or email and password, we store your account ID,
              display name, email address, and optional profile photo URL solely to authenticate you
              and personalize your library.
            </p>
            <p>
              When you use Memora on Android and choose to enable auto-save, the app requests media
              permissions (<code>READ_MEDIA_IMAGES</code> and <code>READ_MEDIA_VIDEO</code>, or
              storage permission on older Android versions) so new screenshots, downloads, WhatsApp
              media, and videos can appear automatically inside Memora. You can turn auto-save off
              at any time in Settings.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">3. Photos, Videos &amp; Scene Indexing</h3>
            <p>
              Your photos and videos are stored locally on your device for fast offline access.
              Original video files remain on your device and are streamed locally inside the app;
              Memora does not upload video files to cloud storage.
            </p>
            <p>
              When scene tagging is enabled, a downscaled temporary preview image is processed to
              generate searchable titles, descriptions, tags, categories, mood labels, and colors.
              On the Free plan, AI scene tagging is limited to 15 items per day.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">4. Cross-Device Cloud Sync</h3>
            <p>
              When your email is verified and cloud sync is enabled, Memora stores your albums,
              favorites, scene search index, and compressed JPEG photo previews inside your private,
              owner-only cloud database space. Other users cannot view, search, or access your
              library or account details.
            </p>
            <p>
              Free accounts include cloud backup for up to 100 photos using Compact previews. Memora
              Pro accounts unlock expanded backup capacity (up to 5,000 photos), Standard preview
              quality, and cross-device Ask Memora chat history sync.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">5. Ask Memora, Voice &amp; Web Search</h3>
            <p>
              Questions you send to Ask Memora are processed along with relevant scene metadata from
              your library and saved chat index to generate answers. On Free accounts, chat history
              stays stored locally on your device; on Pro accounts, chat threads can sync across
              your signed-in devices.
            </p>
            <p>
              If you tap the microphone button for voice input, audio is processed by your
              device&apos;s or browser&apos;s speech recognition service solely to transcribe your
              request into text. If you use Pro Web Search mode, your query may be grounded with
              live web results.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">6. Age Requirement ({LEGAL_MIN_AGE})</h3>
            <p>
              Memora is intended for users aged 13 and older. We do not knowingly collect personal
              information from children under 13. If you believe a child under 13 has provided
              personal data, please email{" "}
              <a
                href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
                className="text-blue-600 hover:underline font-medium"
              >
                {LEGAL_SUPPORT_EMAIL}
              </a>{" "}
              and we will promptly remove it.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">7. Your Controls &amp; Account Deletion</h3>
            <p>
              You can turn off auto-save from device, pause automatic scene tagging, pause cloud
              sync, export your scene index (JSON), clear search history, or delete photos, videos,
              albums, and saved chats at any time directly in the app. Deleting a synced photo
              removes both your local copy and its synced cloud records.
            </p>
            <p>
              To request full account and cloud data deletion, email{" "}
              <a
                href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
                className="text-blue-600 hover:underline font-medium"
              >
                {LEGAL_SUPPORT_EMAIL}
              </a>{" "}
              from your registered email address. Verified deletion requests are completed{" "}
              {LEGAL_DELETION_TIMELINE}.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">8. Data Sharing &amp; Security</h3>
            <p>
              Memora does not sell, rent, or trade your personal information, photos, videos, or
              viewing habits to advertisers or data brokers. We share data only with essential
              infrastructure providers required to operate authentication, private cloud sync, and
              requested AI or web-search features, protected by encrypted connections and strict
              owner-only database access rules.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">9. Updates &amp; Contact</h3>
            <p>
              We may update this Privacy Policy as Memora evolves. Material updates will be posted
              here with a revised effective date. For questions or privacy requests under NDPA 2023
              or other applicable laws, contact{" "}
              <a
                href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
                className="text-blue-600 hover:underline font-medium"
              >
                {LEGAL_SUPPORT_EMAIL}
              </a>
              .
            </p>
          </section>
        </>
      ) : (
        <>
          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">1. Acceptance &amp; Eligibility</h3>
            <p>
              By creating an account or using {LEGAL_COMPANY_NAME}, you agree to these Terms of
              Service and our Privacy Policy. You must be at least 13 years old to use Memora. If
              you do not agree with these terms, please discontinue use of the app.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">2. Your Content &amp; Ownership</h3>
            <p>
              You retain full ownership of every photo, video, title, caption, note, and album you
              store or create in Memora. You grant {LEGAL_COMPANY_NAME} only the limited technical
              permission needed to resize previews, index scenes, organize, and display your content
              back to you across your signed-in devices.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">3. Free &amp; Pro Plans</h3>
            <p>
              Memora offers a Free plan and an optional Memora Pro subscription priced at{" "}
              <strong>$2.99/month</strong> or <strong>$24.99/year</strong> (prices may vary by
              region and applicable taxes displayed in the store).
            </p>
            <p>
              <strong>Free Plan</strong> includes local photo and video storage, core editing
              previews, manual albums, cloud backup up to 100 photos (Compact previews), 15 AI scene
              tags per day, and 10 Ask Memora messages per day with local chat history.
            </p>
            <p>
              <strong>Memora Pro</strong> unlocks expanded cloud backup (up to 5,000 photos),
              Standard cloud preview quality, unlimited AI scene tagging, unlimited Ask Memora
              messages with cross-device chat history sync, Web Search mode, Smart Organize albums,
              batch re-indexing, and edited video clip exports.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">4. Subscriptions, Cancellation &amp; Refunds</h3>
            <p>
              The Samsung Galaxy Store edition of Memora is free to download and uses the Free plan
              limits. When you upgrade to Memora Pro on the web via <strong>Paystack</strong> (or
              through a store billing system where available), subscriptions renew automatically
              unless canceled before the end of the current billing period. You may cancel anytime,
              and Pro access continues until the end of your paid period.
            </p>
            <p>
              Refund requests for store purchases are handled directly through the Samsung Galaxy
              Store under their published refund policies. For web subscription billing questions
              or refund requests, email{" "}
              <a
                href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
                className="text-blue-600 hover:underline font-medium"
              >
                {LEGAL_SUPPORT_EMAIL}
              </a>
              .
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">5. Account Security &amp; Acceptable Use</h3>
            <p>
              You are responsible for keeping your account credentials secure and for activity under
              your account. You agree not to upload unlawful, harmful, or infringing content, abuse
              AI indexing or chat endpoints, attempt to access another user&apos;s private library,
              or bypass plan usage limits.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">6. Availability &amp; Backups</h3>
            <p>
              Memora cloud backups store compressed photo previews for convenient multi-device
              browsing and do not replace independent archives of your original full-resolution
              photos and videos. Memora is provided &ldquo;as is&rdquo; without warranties of
              uninterrupted availability.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">7. Termination &amp; Data Deletion</h3>
            <p>
              You may stop using Memora and sign out at any time, or request full account deletion
              by emailing{" "}
              <a
                href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
                className="text-blue-600 hover:underline font-medium"
              >
                {LEGAL_SUPPORT_EMAIL}
              </a>{" "}
              (processed {LEGAL_DELETION_TIMELINE}). We may suspend accounts that materially
              violate these terms.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold text-zinc-900">8. Governing Law &amp; Contact</h3>
            <p>
              These Terms of Service are governed by the laws of the Federal Republic of{" "}
              {LEGAL_COUNTRY}, without regard to conflict-of-law principles. For questions about
              these terms, contact{" "}
              <a
                href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
                className="text-blue-600 hover:underline font-medium"
              >
                {LEGAL_SUPPORT_EMAIL}
              </a>
              .
            </p>
          </section>
        </>
      )}
    </div>
  );
}
