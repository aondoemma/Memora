import { useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Lock,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { usePlan } from "../contexts/PlanContext";
import { useSettings, type ThemePreference } from "../contexts/SettingsContext";
import { PRO_PRICING } from "../lib/plan";
import {
  getNotificationPermissionState,
  requestAppNotificationPermission,
  type NotificationPermissionState,
} from "../lib/notifications";
import { clearRecentSearches } from "../lib/storage";
import type { AlbumRecord, PhotoRecord } from "../types";
import { LegalModal, type LegalTab } from "./LegalModal";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  photos: PhotoRecord[];
  albums: AlbumRecord[];
  syncing: boolean;
  syncStatus: string | null;
  lastSyncedAt: number | null;
  onSyncLocalToCloud: () => Promise<void>;
  onPullFromCloud: () => Promise<void>;
  onRestoreSamples: () => Promise<void>;
  onShowToast: (msg: string) => void;
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-zinc-900">{label}</p>
        <p className="text-xs text-zinc-500 mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors cursor-pointer ${
          checked ? "bg-blue-600" : "bg-zinc-300 dark:bg-zinc-700"
        }`}
      >
        <span
          className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsModal({
  open,
  onClose,
  photos,
  albums,
  syncing,
  syncStatus,
  lastSyncedAt,
  onSyncLocalToCloud,
  onPullFromCloud,
  onRestoreSamples,
  onShowToast,
}: SettingsModalProps) {
  const {
    user,
    authError,
    authNotice,
    resendVerificationEmail,
    refreshVerificationStatus,
    signOutUser,
    clearAuthMessages,
  } = useAuth();
  const { settings, updateSettings } = useSettings();
  const { isPro, limits, usage, openProModal } = usePlan();

  const photoBackupCount = photos.filter((p) => p.mediaType !== "video").length;
  const effectiveQuality = isPro ? settings.cloudBackupQuality : "compact";

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmResetSamples, setConfirmResetSamples] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>("privacy");
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState()
  );

  useEffect(() => {
    if (!open) return;
    const syncPerm = () => setNotifPermission(getNotificationPermissionState());
    syncPerm();
    window.addEventListener("focus", syncPerm);
    document.addEventListener("visibilitychange", syncPerm);
    return () => {
      window.removeEventListener("focus", syncPerm);
      document.removeEventListener("visibilitychange", syncPerm);
    };
  }, [open]);

  if (!open) return null;

  const initials = (user?.displayName ?? user?.email ?? "M")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const providerId = user?.providerData?.[0]?.providerId ?? "";
  const providerLabel =
    providerId === "google.com"
      ? "Google"
      : providerId === "apple.com"
      ? "Apple"
      : "Email & Password";

  const lastSyncedLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "Not synced yet";

  const openLegal = (tab: LegalTab) => {
    setLegalTab(tab);
    setLegalOpen(true);
  };

  const handleClearSearches = () => {
    clearRecentSearches();
    onShowToast("Recent search history cleared");
  };

  const handleExportMetadata = () => {
    const payload = {
      app: "Memora",
      exportedAt: new Date().toISOString(),
      albumCount: albums.length,
      photoCount: photos.length,
      albums,
      photos: photos.map((p) => ({
        id: p.id,
        title: p.title,
        sceneCategory: p.sceneCategory,
        sceneDescription: p.sceneDescription,
        tags: p.tags,
        mood: p.mood,
        timeOfDay: p.timeOfDay,
        setting: p.setting,
        favorite: p.favorite,
        albumIds: p.albumIds,
        dateTaken: p.dateTaken,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `memora-index-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    onShowToast("Scene index exported");
  };

  const themeOptions: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        >
          <div className="sm:hidden pt-3 pb-1 flex justify-center">
            <div className="h-1.5 w-10 rounded-full bg-zinc-300" />
          </div>

          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">Settings</h2>
              <p className="text-xs text-zinc-500">Account, theme, sync &amp; legal</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="overflow-y-auto px-5 py-5 space-y-6">
            {(authError || authNotice) && (
              <div className="space-y-2 min-w-0">
                {authError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-start justify-between gap-2 overflow-hidden">
                    <span className="min-w-0 flex-1 break-words leading-relaxed">
                      {authError.startsWith("{")
                        ? "Cloud sync ran into a temporary permissions issue. Please tap Back up to cloud to retry."
                        : authError}
                    </span>
                    <button
                      type="button"
                      onClick={clearAuthMessages}
                      aria-label="Dismiss error"
                      className="shrink-0 opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                {authNotice && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-700 break-words leading-relaxed">
                    {authNotice}
                  </div>
                )}
              </div>
            )}

            {/* Account & Cloud Sync */}
            {user && (
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Account &amp; Cloud Sync
                </h3>

                <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 flex items-center gap-3.5">
                  {user.photoURL && !avatarFailed ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName ?? "Profile avatar"}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-12 w-12 rounded-full object-cover border border-zinc-200 shrink-0"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                      {initials}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-zinc-900">
                      {user.displayName ?? "Memora Account"}
                    </p>
                    <p className="truncate text-xs text-zinc-500">{user.email}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 flex items-center gap-1">
                      {user.emailVerified ? (
                        <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertCircle className="h-3 w-3 text-amber-500 shrink-0" />
                      )}
                      <span>
                        {providerLabel} · {user.emailVerified ? lastSyncedLabel : "Email not verified"}
                      </span>
                    </p>
                  </div>
                </div>

                {!user.emailVerified && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                    <p className="text-xs text-amber-800 leading-relaxed">
                      Verify your email address to enable cross-device cloud sync. You can keep using Memora locally right now.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void resendVerificationEmail()}
                        className="min-h-[36px] rounded-lg bg-white border border-amber-200 px-3 text-xs font-medium text-zinc-900 hover:bg-zinc-50 cursor-pointer"
                      >
                        Resend link
                      </button>
                      <button
                        type="button"
                        disabled={checkingVerify}
                        onClick={async () => {
                          setCheckingVerify(true);
                          await refreshVerificationStatus();
                          setCheckingVerify(false);
                        }}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                      >
                        {checkingVerify && <Loader2 className="h-3 w-3 animate-spin" />}
                        I&apos;ve verified
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={syncing || !user.emailVerified}
                    onClick={() => void onSyncLocalToCloud()}
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {syncing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="h-3.5 w-3.5" />
                    )}
                    Back up to cloud
                  </button>
                  <button
                    type="button"
                    disabled={syncing || !user.emailVerified}
                    onClick={() => void onPullFromCloud()}
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                    Refresh from cloud
                  </button>
                </div>

                {syncStatus && (
                  <p className="text-xs text-blue-700 bg-blue-50 border border-blue-200/70 rounded-xl px-3.5 py-2">
                    {syncStatus}
                  </p>
                )}
              </section>
            )}

            {/* Memora Plan */}
            <section className="space-y-3 border-t border-zinc-200 pt-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Memora Plan
                </h3>
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700">
                  {isPro ? "Pro" : "Free"}
                </span>
              </div>

              <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">
                      {isPro ? "Memora Pro Active" : "Free Plan"}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 leading-relaxed">
                      {isPro
                        ? "All cloud sync, AI, and video export features unlocked."
                        : "100 cloud photos · 15 AI tags/day · 10 Ask msgs/day"}
                    </p>
                  </div>
                  {!isPro && (
                    <button
                      type="button"
                      onClick={() => openProModal("general")}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Pro · {PRO_PRICING.monthlyAmount}
                    </button>
                  )}
                </div>

                {!isPro && (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-white border border-zinc-200/80 py-2 px-1">
                      <p className="text-xs font-semibold text-zinc-900 tabular-nums">
                        {Math.min(usage.aiTags, limits.aiTagsPerDay)}/{limits.aiTagsPerDay}
                      </p>
                      <p className="text-[10px] text-zinc-500">AI tags today</p>
                    </div>
                    <div className="rounded-xl bg-white border border-zinc-200/80 py-2 px-1">
                      <p className="text-xs font-semibold text-zinc-900 tabular-nums">
                        {Math.min(usage.askMessages, limits.askMessagesPerDay)}/
                        {limits.askMessagesPerDay}
                      </p>
                      <p className="text-[10px] text-zinc-500">Ask today</p>
                    </div>
                    <div className="rounded-xl bg-white border border-zinc-200/80 py-2 px-1">
                      <p className="text-xs font-semibold text-zinc-900 tabular-nums">
                        {Math.min(photoBackupCount, limits.cloudPhotosMax)}/{limits.cloudPhotosMax}
                      </p>
                      <p className="text-[10px] text-zinc-500">Cloud photos</p>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Appearance */}
            <section className="space-y-3 border-t border-zinc-200 pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Appearance
              </h3>
              <div className="grid grid-cols-3 rounded-xl bg-zinc-100 p-1 gap-1">
                {themeOptions.map(({ value, label, icon: Icon }) => {
                  const active = settings.theme === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => updateSettings({ theme: value })}
                      className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-white text-zinc-900 shadow-xs"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-4 pt-1">
                <div>
                  <p className="text-sm font-medium text-zinc-900">Default photo grid</p>
                  <p className="text-xs text-zinc-500">Layout when opening your library</p>
                </div>
                <div className="inline-flex rounded-lg bg-zinc-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => updateSettings({ defaultGridDensity: "spacious" })}
                    className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium cursor-pointer ${
                      settings.defaultGridDensity === "spacious"
                        ? "bg-white text-zinc-900 shadow-xs"
                        : "text-zinc-600"
                    }`}
                  >
                    Spacious
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ defaultGridDensity: "compact" })}
                    className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium cursor-pointer ${
                      settings.defaultGridDensity === "compact"
                        ? "bg-white text-zinc-900 shadow-xs"
                        : "text-zinc-600"
                    }`}
                  >
                    Compact
                  </button>
                </div>
              </div>
            </section>

            {/* Organization & Sync Preferences */}
            <section className="border-t border-zinc-200 pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                Organization &amp; Sync
              </h3>
              <div className="divide-y divide-zinc-200">
                <ToggleRow
                  label="Auto-save from device"
                  description="Automatically add new screenshots, downloads, WhatsApp media, and videos"
                  checked={settings.autoSaveDeviceMedia}
                  onChange={(autoSaveDeviceMedia) => updateSettings({ autoSaveDeviceMedia })}
                />
                <ToggleRow
                  label="Auto-tag scenes on upload"
                  description="Analyze added photos right away for scene search"
                  checked={settings.autoIndexOnUpload}
                  onChange={(autoIndexOnUpload) => updateSettings({ autoIndexOnUpload })}
                />
                <ToggleRow
                  label="Auto-sync to cloud"
                  description="Mirror new uploads, favorites, and albums automatically"
                  checked={settings.autoCloudSync}
                  onChange={(autoCloudSync) => updateSettings({ autoCloudSync })}
                />
                <ToggleRow
                  label="Show month headings"
                  description="Group timeline photos by month and year"
                  checked={settings.showDateHeaders}
                  onChange={(showDateHeaders) => updateSettings({ showDateHeaders })}
                />
                <div className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-zinc-900">Cloud preview quality</p>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {isPro
                        ? "Compact saves data and speeds up cross-device loading"
                        : "Compact is included on Free · Standard requires Memora Pro"}
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (!isPro) {
                          openProModal("cloud-quality");
                          return;
                        }
                        updateSettings({ cloudBackupQuality: "standard" });
                      }}
                      className={`min-h-[34px] inline-flex items-center gap-1 rounded-md px-2.5 text-xs font-medium cursor-pointer ${
                        effectiveQuality === "standard"
                          ? "bg-white text-zinc-900 shadow-xs"
                          : "text-zinc-600"
                      }`}
                    >
                      {!isPro && <Lock className="h-3 w-3 text-zinc-400" />}
                      Standard
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSettings({ cloudBackupQuality: "compact" })}
                      className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium cursor-pointer ${
                        effectiveQuality === "compact"
                          ? "bg-white text-zinc-900 shadow-xs"
                          : "text-zinc-600"
                      }`}
                    >
                      Compact
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Notifications */}
            <section className="border-t border-zinc-200 pt-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Notifications
                </h3>
                {notifPermission !== "granted" && notifPermission !== "unsupported" && (
                  <button
                    type="button"
                    onClick={async () => {
                      const next = await requestAppNotificationPermission();
                      setNotifPermission(next);
                      if (next === "granted") {
                        onShowToast("Notifications enabled");
                      } else if (next === "denied") {
                        onShowToast("Enable notifications in your phone settings");
                      }
                    }}
                    className="min-h-[32px] inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    Allow Alerts
                  </button>
                )}
              </div>

              {notifPermission === "denied" && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Notifications are blocked by your device. Turn them on in system settings to receive alerts.
                </p>
              )}

              <div className="divide-y divide-zinc-100">
                <ToggleRow
                  label="Enable notifications"
                  description="Master switch for Memora alerts on this device"
                  checked={settings.notificationsEnabled}
                  onChange={async (notificationsEnabled) => {
                    updateSettings({ notificationsEnabled });
                    if (notificationsEnabled && notifPermission === "default") {
                      const next = await requestAppNotificationPermission();
                      setNotifPermission(next);
                    }
                  }}
                />
                {settings.notificationsEnabled && (
                  <>
                    <ToggleRow
                      label="AI replies when away"
                      description="Only alerts you if Memora finishes replying after you leave the app"
                      checked={settings.notifyAiRepliesWhenAway}
                      onChange={(notifyAiRepliesWhenAway) =>
                        updateSettings({ notifyAiRepliesWhenAway })
                      }
                    />
                    <ToggleRow
                      label="Backups & auto-saves"
                      description="Get notified when cloud backups finish or new media is saved"
                      checked={settings.notifyBackupsAndAutoSaves}
                      onChange={(notifyBackupsAndAutoSaves) =>
                        updateSettings({ notifyBackupsAndAutoSaves })
                      }
                    />
                    {!isPro && (
                      <ToggleRow
                        label="Daily Pro highlights"
                        description="At most one reminder every 24 hours about Memora Pro"
                        checked={settings.notifyDailyProTips}
                        onChange={(notifyDailyProTips) =>
                          updateSettings({ notifyDailyProTips })
                        }
                      />
                    )}
                  </>
                )}
              </div>
            </section>

            {/* Storage & Data */}
            <section className="border-t border-zinc-200 pt-5 space-y-1">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                Library &amp; Data
              </h3>
              <button
                type="button"
                onClick={handleExportMetadata}
                className="w-full min-h-[46px] flex items-center justify-between rounded-xl px-3 hover:bg-zinc-50 transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-3 text-sm font-medium text-zinc-900">
                  <Download className="h-4 w-4 text-zinc-500" />
                  Export scene index (JSON)
                </span>
                <ChevronRight className="h-4 w-4 text-zinc-400" />
              </button>

              <button
                type="button"
                onClick={handleClearSearches}
                className="w-full min-h-[46px] flex items-center justify-between rounded-xl px-3 hover:bg-zinc-50 transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-3 text-sm font-medium text-zinc-900">
                  <Trash2 className="h-4 w-4 text-zinc-500" />
                  Clear recent search history
                </span>
                <ChevronRight className="h-4 w-4 text-zinc-400" />
              </button>

              {!confirmResetSamples ? (
                <button
                  type="button"
                  onClick={() => setConfirmResetSamples(true)}
                  className="w-full min-h-[46px] flex items-center justify-between rounded-xl px-3 hover:bg-zinc-50 transition-colors cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3 text-sm font-medium text-zinc-900">
                    <RotateCcw className="h-4 w-4 text-zinc-500" />
                    Restore sample photo roll
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-center justify-between gap-2">
                  <span className="text-xs text-amber-800">
                    Replace local photos with the 6 starter samples?
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmResetSamples(false)}
                      className="min-h-[34px] rounded-lg px-2.5 text-xs font-medium text-zinc-700 hover:bg-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onRestoreSamples();
                        setConfirmResetSamples(false);
                      }}
                      className="min-h-[34px] rounded-lg bg-amber-600 px-3 text-xs font-medium text-white hover:bg-amber-700 cursor-pointer"
                    >
                      Restore
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Legal & About */}
            <section className="border-t border-zinc-200 pt-5 space-y-1">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                Legal &amp; About
              </h3>
              <button
                type="button"
                onClick={() => openLegal("privacy")}
                className="w-full min-h-[46px] flex items-center justify-between rounded-xl px-3 hover:bg-zinc-50 transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-3 text-sm font-medium text-zinc-900">
                  <ShieldCheck className="h-4 w-4 text-zinc-500" />
                  Privacy Policy
                </span>
                <ChevronRight className="h-4 w-4 text-zinc-400" />
              </button>
              <button
                type="button"
                onClick={() => openLegal("terms")}
                className="w-full min-h-[46px] flex items-center justify-between rounded-xl px-3 hover:bg-zinc-50 transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-3 text-sm font-medium text-zinc-900">
                  <FileText className="h-4 w-4 text-zinc-500" />
                  Terms of Service
                </span>
                <ChevronRight className="h-4 w-4 text-zinc-400" />
              </button>
              <p className="px-3 pt-2 text-xs text-zinc-500 tabular-nums">
                Memora · Version 1.2.2 · {photos.length} items · {albums.length} albums
              </p>
            </section>

            {/* Sign out */}
            <div className="border-t border-zinc-200 pt-4 pb-safe">
              {!confirmSignOut ? (
                <button
                  type="button"
                  onClick={() => setConfirmSignOut(true)}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 text-sm font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
                  <span className="text-xs font-medium text-red-700">
                    Sign out and return to login screen?
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmSignOut(false)}
                      className="min-h-[34px] rounded-lg px-2.5 text-xs font-medium text-zinc-700 hover:bg-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setConfirmSignOut(false);
                        await signOutUser();
                        onClose();
                      }}
                      className="min-h-[34px] rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <LegalModal
        open={legalOpen}
        initialTab={legalTab}
        onClose={() => setLegalOpen(false)}
      />
    </>
  );
}
