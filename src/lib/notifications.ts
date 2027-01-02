export interface NotificationPrefs {
  notificationsEnabled: boolean;
  notifyAiRepliesWhenAway: boolean;
  notifyBackupsAndAutoSaves: boolean;
  notifyDailyProTips: boolean;
}

export type NotificationPermissionState = "granted" | "denied" | "default" | "unsupported";
export type NotificationTargetTab = "photos" | "ask" | "pro";

interface NativeNotifyBridge {
  getNotificationPermissionStatus?: () => string;
  requestNotificationPermission?: () => void;
  showNotification?: (
    title: string,
    body: string,
    channel: "activity" | "pro",
    onlyWhenBackground: boolean,
    targetTab: string
  ) => void;
  syncProReminder?: (enabled: boolean, isPro: boolean) => void;
}

function getNativeBridge(): NativeNotifyBridge | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { MemoraNative?: NativeNotifyBridge };
  return w.MemoraNative ?? null;
}

export function isNativeAndroidNotifications(): boolean {
  return typeof getNativeBridge()?.showNotification === "function";
}

export function getNotificationPermissionState(): NotificationPermissionState {
  const native = getNativeBridge();
  if (native && typeof native.getNotificationPermissionStatus === "function") {
    try {
      const status = native.getNotificationPermissionStatus();
      if (status === "granted" || status === "denied" || status === "default") {
        return status;
      }
    } catch {
      // ignore bridge errors
    }
  }
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestAppNotificationPermission(): Promise<NotificationPermissionState> {
  const native = getNativeBridge();
  if (native && typeof native.requestNotificationPermission === "function") {
    try {
      native.requestNotificationPermission();
      // Give the native Android dialog a moment if user taps allow quickly; callers also re-check on focus
      return getNotificationPermissionState();
    } catch {
      return "denied";
    }
  }
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return "denied";
  }
}

export function sendAppNotification({
  title,
  body,
  channel = "activity",
  onlyWhenBackground = false,
  targetTab = "photos",
}: {
  title: string;
  body: string;
  channel?: "activity" | "pro";
  onlyWhenBackground?: boolean;
  targetTab?: NotificationTargetTab;
}): boolean {
  const native = getNativeBridge();
  if (native && typeof native.showNotification === "function") {
    try {
      native.showNotification(title, body, channel, onlyWhenBackground, targetTab);
      return true;
    } catch {
      return false;
    }
  }

  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  if (onlyWhenBackground) {
    const isVisible =
      document.visibilityState === "visible" &&
      !document.hidden &&
      (typeof document.hasFocus !== "function" || document.hasFocus());
    if (isVisible) return false;
  }

  try {
    const n = new Notification(title, {
      body,
      icon: "/pwa-192x192.png",
      badge: "/pwa-192x192.png",
    });
    n.onclick = () => {
      try {
        window.focus();
        const w = window as Window & { memoraOpenTab?: (tab: string) => void };
        w.memoraOpenTab?.(targetTab);
        n.close();
      } catch {
        // ignore click errors
      }
    };
    return true;
  } catch {
    return false;
  }
}

export function notifyAiReplyReady(replyText: string, prefs: NotificationPrefs): void {
  if (!prefs.notificationsEnabled || !prefs.notifyAiRepliesWhenAway) return;
  const cleaned = replyText.replace(/\s+/g, " ").trim();
  const preview = cleaned.length > 140 ? `${cleaned.slice(0, 137)}...` : cleaned;
  sendAppNotification({
    title: "Memora replied",
    body: preview || "Your answer is ready in Ask Memora.",
    channel: "activity",
    onlyWhenBackground: true,
    targetTab: "ask",
  });
}

export function notifyBackupSuccess(
  uploadedPhotos: number,
  uploadedAlbums: number,
  prefs: NotificationPrefs
): void {
  if (!prefs.notificationsEnabled || !prefs.notifyBackupsAndAutoSaves) return;
  if (uploadedPhotos <= 0 && uploadedAlbums <= 0) return;

  const parts: string[] = [];
  if (uploadedPhotos > 0) {
    parts.push(`${uploadedPhotos} ${uploadedPhotos === 1 ? "photo" : "photos"}`);
  }
  if (uploadedAlbums > 0) {
    parts.push(`${uploadedAlbums} ${uploadedAlbums === 1 ? "album" : "albums"}`);
  }

  sendAppNotification({
    title: "Backup complete",
    body: `Safely backed up ${parts.join(" and ")} to your Memora cloud.`,
    channel: "activity",
    onlyWhenBackground: false,
    targetTab: "photos",
  });
}

// Batch rapid auto-saves so importing several screenshots/videos sends 1 clean alert.
let autoSaveTimer: number | null = null;
let autoSaveCount = 0;
let autoSaveLastFolder = "";

export function notifyAutoSaveQueued(folderTag: string | undefined, prefs: NotificationPrefs): void {
  if (!prefs.notificationsEnabled || !prefs.notifyBackupsAndAutoSaves) return;
  autoSaveCount += 1;
  if (folderTag) autoSaveLastFolder = folderTag;

  if (autoSaveTimer !== null) {
    window.clearTimeout(autoSaveTimer);
  }
  autoSaveTimer = window.setTimeout(() => {
    const count = autoSaveCount;
    const folder = autoSaveLastFolder;
    autoSaveCount = 0;
    autoSaveLastFolder = "";
    autoSaveTimer = null;

    if (count <= 0) return;
    const body =
      count === 1
        ? folder
          ? `Saved 1 new item from ${folder} to Memora.`
          : "Saved 1 new item to Memora."
        : `Saved ${count} new items to Memora.`;

    sendAppNotification({
      title: "Auto-saved to Memora",
      body,
      channel: "activity",
      onlyWhenBackground: false,
      targetTab: "photos",
    });
  }, 3500);
}

const WEB_PRO_REMINDER_KEY = "memora_web_pro_reminder_last_at";
const WEB_PRO_REMINDER_COPY = [
  {
    title: "Back up 5,000+ photos in HD",
    body: "Upgrade to Memora Pro for expanded cloud storage, Smart Organize, and unlimited AI chat.",
  },
  {
    title: "Ask Memora with live Web Search",
    body: "Memora Pro unlocks live web-grounded answers, unlimited scene tagging, and batch re-indexing.",
  },
  {
    title: "Organize faster with Smart Albums",
    body: "Let Memora Pro automatically group your library by trip, lighting, and moment.",
  },
];
const DAY_MS = 24 * 60 * 60 * 1000;

export function syncProReminderSchedule(enabled: boolean, isPro: boolean): void {
  const native = getNativeBridge();
  if (native && typeof native.syncProReminder === "function") {
    try {
      native.syncProReminder(enabled, isPro);
      return;
    } catch {
      // fall through to web fallback
    }
  }

  // Web/PWA fallback: check at most once every 24 hours when user opens the app.
  if (!enabled || isPro) return;
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    const raw = localStorage.getItem(WEB_PRO_REMINDER_KEY);
    const lastAt = raw ? Number(raw) : 0;
    const now = Date.now();
    if (!Number.isFinite(lastAt) || lastAt === 0) {
      localStorage.setItem(WEB_PRO_REMINDER_KEY, String(now));
      return;
    }
    if (now - lastAt < DAY_MS) return;

    const idx = Math.floor(now / DAY_MS) % WEB_PRO_REMINDER_COPY.length;
    const item = WEB_PRO_REMINDER_COPY[idx];
    const sent = sendAppNotification({
      title: item.title,
      body: item.body,
      channel: "pro",
      onlyWhenBackground: false,
      targetTab: "pro",
    });
    if (sent) {
      localStorage.setItem(WEB_PRO_REMINDER_KEY, String(now));
    }
  } catch {
    // ignore storage errors
  }
}
