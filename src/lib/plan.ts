export type PlanTier = "free" | "pro";

export type ProFeatureKey =
  | "general"
  | "web-search"
  | "smart-albums"
  | "batch-reindex"
  | "video-export"
  | "cloud-quality"
  | "cloud-limit"
  | "ai-tags"
  | "ask-limit"
  | "chat-sync";

export interface PlanLimits {
  cloudPhotosMax: number;
  cloudPreviewQuality: "compact" | "standard";
  aiTagsPerDay: number;
  askMessagesPerDay: number;
  cloudChatSync: boolean;
  webSearch: boolean;
  smartAlbums: boolean;
  batchReindex: boolean;
  videoExport: boolean;
}

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: {
    cloudPhotosMax: 100,
    cloudPreviewQuality: "compact",
    aiTagsPerDay: 15,
    askMessagesPerDay: 10,
    cloudChatSync: false,
    webSearch: false,
    smartAlbums: false,
    batchReindex: false,
    videoExport: false,
  },
  pro: {
    cloudPhotosMax: 5000,
    cloudPreviewQuality: "standard",
    aiTagsPerDay: Infinity,
    askMessagesPerDay: Infinity,
    cloudChatSync: true,
    webSearch: true,
    smartAlbums: true,
    batchReindex: true,
    videoExport: true,
  },
};

export const PRO_PRICING = {
  monthlyAmount: "$2.99",
  monthlyLabel: "$2.99/month",
  yearlyAmount: "$24.99",
  yearlyLabel: "$24.99/year",
  yearlyPerMonth: "$2.08/mo",
  savingsBadge: "Save 30%",
} as const;

export const PRO_REASON_COPY: Record<ProFeatureKey, { title: string; detail: string }> = {
  general: {
    title: "Upgrade to Memora Pro",
    detail:
      "Unlock expanded cloud backup, unlimited AI tagging and chat, Web Search, Smart Organize albums, batch re-indexing, and video exports.",
  },
  "web-search": {
    title: "Web Search is a Pro feature",
    detail:
      "Ground Ask Memora answers with live web results alongside your memories on Memora Pro.",
  },
  "smart-albums": {
    title: "Smart Organize is a Pro feature",
    detail:
      "Automatically group your photos into themed albums by lighting, location, mood, and date with Memora Pro.",
  },
  "batch-reindex": {
    title: "Batch Re-indexing is a Pro feature",
    detail:
      "Select multiple photos and re-index scenes in bulk anytime with unlimited AI tagging on Memora Pro.",
  },
  "video-export": {
    title: "Video Export is a Pro feature",
    detail:
      "Trim, filter, and preview videos free — upgrade to Memora Pro to export edited video clips.",
  },
  "cloud-quality": {
    title: "Standard Preview Quality is Pro-only",
    detail:
      "Free accounts back up using Compact previews to keep sync lightweight. Upgrade to Pro for sharper Standard previews.",
  },
  "cloud-limit": {
    title: "Free cloud backup limit reached (100 photos)",
    detail:
      "New photos are still saved safely on your device. Upgrade to Memora Pro to back up up to 5,000 photos in the cloud.",
  },
  "ai-tags": {
    title: "Daily AI tagging limit reached (15/15)",
    detail:
      "You've used today's 15 free AI scene tags. Your photos still save locally — upgrade to Pro for unlimited tagging.",
  },
  "ask-limit": {
    title: "Daily Ask Memora limit reached (10/10)",
    detail:
      "You've used today's 10 free Ask Memora messages. Come back tomorrow or upgrade to Pro for unlimited chat and cloud history sync.",
  },
  "chat-sync": {
    title: "Cloud Chat Sync is a Pro feature",
    detail:
      "Your chat history stays saved locally on Free accounts. Upgrade to Memora Pro to sync chats across all devices.",
  },
};

export interface DailyUsage {
  date: string;
  aiTags: number;
  askMessages: number;
}

const USAGE_KEY = "memora_daily_usage_v1";

function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function loadDailyUsage(): DailyUsage {
  const today = todayKey();
  try {
    const raw = localStorage.getItem(USAGE_KEY);
    if (!raw) return { date: today, aiTags: 0, askMessages: 0 };
    const parsed = JSON.parse(raw) as Partial<DailyUsage>;
    if (parsed.date !== today) {
      return { date: today, aiTags: 0, askMessages: 0 };
    }
    return {
      date: today,
      aiTags: typeof parsed.aiTags === "number" && parsed.aiTags > 0 ? Math.floor(parsed.aiTags) : 0,
      askMessages:
        typeof parsed.askMessages === "number" && parsed.askMessages > 0
          ? Math.floor(parsed.askMessages)
          : 0,
    };
  } catch {
    return { date: today, aiTags: 0, askMessages: 0 };
  }
}

export function saveDailyUsage(usage: DailyUsage): void {
  try {
    localStorage.setItem(USAGE_KEY, JSON.stringify(usage));
  } catch {
    // ignore storage errors
  }
}

export function incrementAiTagUsageStorage(): DailyUsage {
  const current = loadDailyUsage();
  const next: DailyUsage = { ...current, aiTags: current.aiTags + 1 };
  saveDailyUsage(next);
  return next;
}

export function incrementAskUsageStorage(): DailyUsage {
  const current = loadDailyUsage();
  const next: DailyUsage = { ...current, askMessages: current.askMessages + 1 };
  saveDailyUsage(next);
  return next;
}

export function canUseAiTag(plan: PlanTier, usage: DailyUsage = loadDailyUsage()): boolean {
  return usage.aiTags < PLAN_LIMITS[plan].aiTagsPerDay;
}

export function canUseAskMessage(plan: PlanTier, usage: DailyUsage = loadDailyUsage()): boolean {
  return usage.askMessages < PLAN_LIMITS[plan].askMessagesPerDay;
}

export const PUBLIC_WEB_HOST = "memora-k4ft.onrender.com";
export const PUBLIC_WEB_URL = "https://memora-k4ft.onrender.com";
export const PUBLIC_UPGRADE_URL = "https://memora-k4ft.onrender.com/upgrade";

export function isNativeAndroidApp(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean((window as Window & { MemoraNative?: unknown }).MemoraNative);
}

const PROMO_BANNER_DISMISS_KEY = "memora_pro_banner_dismissed_until";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function isProBannerDismissed(): boolean {
  try {
    const raw = localStorage.getItem(PROMO_BANNER_DISMISS_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && Date.now() < until;
  } catch {
    return false;
  }
}

export function dismissProBanner(): void {
  try {
    localStorage.setItem(PROMO_BANNER_DISMISS_KEY, String(Date.now() + SEVEN_DAYS_MS));
  } catch {
    // ignore storage errors
  }
}
