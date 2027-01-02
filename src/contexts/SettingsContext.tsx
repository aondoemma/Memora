import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type ThemePreference = "light" | "dark" | "system";
export type GridDensity = "spacious" | "compact";
export type CloudBackupQuality = "standard" | "compact";

export interface AppSettings {
  theme: ThemePreference;
  defaultGridDensity: GridDensity;
  autoSaveDeviceMedia: boolean;
  autoIndexOnUpload: boolean;
  autoCloudSync: boolean;
  cloudBackupQuality: CloudBackupQuality;
  showDateHeaders: boolean;
  notificationsEnabled: boolean;
  notifyAiRepliesWhenAway: boolean;
  notifyBackupsAndAutoSaves: boolean;
  notifyDailyProTips: boolean;
}

const STORAGE_KEY = "memora_settings_v1";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  defaultGridDensity: "spacious",
  autoSaveDeviceMedia: true,
  autoIndexOnUpload: true,
  autoCloudSync: true,
  cloudBackupQuality: "compact",
  showDateHeaders: true,
  notificationsEnabled: true,
  notifyAiRepliesWhenAway: true,
  notifyBackupsAndAutoSaves: true,
  notifyDailyProTips: true,
};

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      theme:
        parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "system"
          ? parsed.theme
          : DEFAULT_SETTINGS.theme,
      defaultGridDensity:
        parsed.defaultGridDensity === "compact" || parsed.defaultGridDensity === "spacious"
          ? parsed.defaultGridDensity
          : DEFAULT_SETTINGS.defaultGridDensity,
      autoSaveDeviceMedia:
        typeof parsed.autoSaveDeviceMedia === "boolean"
          ? parsed.autoSaveDeviceMedia
          : DEFAULT_SETTINGS.autoSaveDeviceMedia,
      autoIndexOnUpload:
        typeof parsed.autoIndexOnUpload === "boolean"
          ? parsed.autoIndexOnUpload
          : DEFAULT_SETTINGS.autoIndexOnUpload,
      autoCloudSync:
        typeof parsed.autoCloudSync === "boolean"
          ? parsed.autoCloudSync
          : DEFAULT_SETTINGS.autoCloudSync,
      cloudBackupQuality:
        parsed.cloudBackupQuality === "compact" || parsed.cloudBackupQuality === "standard"
          ? parsed.cloudBackupQuality
          : DEFAULT_SETTINGS.cloudBackupQuality,
      showDateHeaders:
        typeof parsed.showDateHeaders === "boolean"
          ? parsed.showDateHeaders
          : DEFAULT_SETTINGS.showDateHeaders,
      notificationsEnabled:
        typeof parsed.notificationsEnabled === "boolean"
          ? parsed.notificationsEnabled
          : DEFAULT_SETTINGS.notificationsEnabled,
      notifyAiRepliesWhenAway:
        typeof parsed.notifyAiRepliesWhenAway === "boolean"
          ? parsed.notifyAiRepliesWhenAway
          : DEFAULT_SETTINGS.notifyAiRepliesWhenAway,
      notifyBackupsAndAutoSaves:
        typeof parsed.notifyBackupsAndAutoSaves === "boolean"
          ? parsed.notifyBackupsAndAutoSaves
          : DEFAULT_SETTINGS.notifyBackupsAndAutoSaves,
      notifyDailyProTips:
        typeof parsed.notifyDailyProTips === "boolean"
          ? parsed.notifyDailyProTips
          : DEFAULT_SETTINGS.notifyDailyProTips,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface SettingsContextValue {
  settings: AppSettings;
  resolvedTheme: "light" | "dark";
  updateSettings: (patch: Partial<AppSettings>) => void;
  toggleThemeQuick: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => loadInitialSettings());
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const resolvedTheme: "light" | "dark" =
    settings.theme === "dark" || (settings.theme === "system" && systemDark)
      ? "dark"
      : "light";

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", resolvedTheme === "dark" ? "#0B0D12" : "#2563EB");
    }
  }, [resolvedTheme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleThemeQuick = useCallback(() => {
    setSettings((prev) => {
      const currentIsDark =
        prev.theme === "dark" || (prev.theme === "system" && systemDark);
      return { ...prev, theme: currentIsDark ? "light" : "dark" };
    });
  }, [systemDark]);

  return (
    <SettingsContext.Provider
      value={{ settings, resolvedTheme, updateSettings, toggleThemeQuick }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error("useSettings must be used inside SettingsProvider");
  }
  return ctx;
}
