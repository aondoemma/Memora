import { useCallback, useEffect, useRef, useState } from "react";
import {
  FolderOpen,
  HelpCircle,
  Images,
  Layers,
  MessageSquare,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";
import { useAuth } from "./contexts/AuthContext";
import { usePlan } from "./contexts/PlanContext";
import { useSettings } from "./contexts/SettingsContext";
import { analyzePhotoScene, PlanApiError } from "./lib/api";
import {
  notifyAutoSaveQueued,
  notifyBackupSuccess,
  syncProReminderSchedule,
} from "./lib/notifications";
import { canUseAiTag } from "./lib/plan";
import {
  createCloudAlbum,
  createCloudPhotoWithBlob,
  deleteCloudAlbum,
  deleteCloudPhotos,
  fetchCloudLibrary,
  fetchPhotoBlob,
  syncLocalLibraryToCloud,
  updateCloudAlbum,
  updateCloudPhotoAlbums,
  updateCloudPhotoFavorite,
  updateCloudPhotoScene,
} from "./lib/cloudSync";
import {
  cleanTitleFromFilename,
  imageSrcToAnalysisBase64,
  processUploadedFile,
} from "./lib/imageUtils";
import { consumeSharedImages } from "./lib/shareIntake";
import {
  deleteAlbumById,
  deletePhotosByIds,
  loadLibrary,
  resetDemoLibrary,
  saveAlbum,
  savePhoto,
  savePhotosBulk,
} from "./lib/storage";
import type { AlbumRecord, AppTab, PhotoRecord } from "./types";
import { PhotoActionSheet } from "./components/ActionSheet";
import { AlbumsView } from "./components/AlbumsView";
import { AskView } from "./components/AskView";
import { AuthGateScreen } from "./components/AuthGateScreen";
import { BrandLogo } from "./components/BrandLogo";
import { HelpModal } from "./components/HelpModal";
import { LegalModal, type LegalTab } from "./components/LegalModal";
import { LightboxModal } from "./components/LightboxModal";
import { PhotosView } from "./components/PhotosView";
import { OfflineIndicator, PWAInstallBanner } from "./components/PWAInstallButton";
import { ScenesView } from "./components/ScenesView";
import { SearchView } from "./components/SearchView";
import { SettingsModal } from "./components/SettingsModal";
import { SpatialGallery3D } from "./components/SpatialGallery3D";
import { UploadSheet } from "./components/UploadSheet";

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Images }> = [
  { id: "photos", label: "All", icon: Images },
  { id: "scenes", label: "Scenes", icon: Layers },
  { id: "search", label: "Search", icon: Search },
  { id: "ask", label: "Ask", icon: MessageSquare },
  { id: "albums", label: "Albums", icon: FolderOpen },
];

export default function App() {
  const { user, authReady } = useAuth();
  const { settings, resolvedTheme, toggleThemeQuick } = useSettings();
  const {
    plan,
    isPro,
    limits,
    recordAiTag,
    syncUsageFromServer,
    refreshPlanStatus,
    openProModal,
    setCloudPhotoCount,
  } = usePlan();
  const effectiveCloudQuality = isPro ? settings.cloudBackupQuality : "compact";

  const [activeTab, setActiveTab] = useState<AppTab>("photos");
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [albums, setAlbums] = useState<AlbumRecord[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>("privacy");
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [gallery3DOpen, setGallery3DOpen] = useState(false);
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);
  const isNativeApp =
    typeof window !== "undefined" &&
    Boolean((window as Window & { MemoraNative?: unknown }).MemoraNative);
  const [photoMenuId, setPhotoMenuId] = useState<string | null>(null);
  const [selectRequest, setSelectRequest] = useState<{ photoId: string; nonce: number } | null>(
    null
  );
  const [pendingSearchQuery, setPendingSearchQuery] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; ignored: boolean } | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const photosRef = useRef<PhotoRecord[]>([]);
  const albumsRef = useRef<AlbumRecord[]>([]);
  const autoSaveRef = useRef<boolean>(settings.autoSaveDeviceMedia);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const pulledUidRef = useRef<string | null>(null);
  const pendingCreatesRef = useRef<Map<string, Promise<void>>>(new Map());

  const canCloudSync = Boolean(user && user.emailVerified && settings.autoCloudSync);

  // Keep native 24-hour Pro reminder in sync with plan & notification settings
  useEffect(() => {
    if (!authReady || !user) return;
    syncProReminderSchedule(
      settings.notificationsEnabled && settings.notifyDailyProTips,
      isPro
    );
  }, [authReady, user, isPro, settings.notificationsEnabled, settings.notifyDailyProTips]);

  // Allow tapping an Android/Web notification to jump directly to the relevant screen
  useEffect(() => {
    const win = window as Window & { memoraOpenTab?: (tab: string) => void };
    win.memoraOpenTab = (tab: string) => {
      if (tab === "ask") setActiveTab("ask");
      else if (tab === "pro") openProModal("general");
      else if (tab === "photos" || tab === "scenes" || tab === "search" || tab === "albums") {
        setActiveTab(tab);
      }
    };
    return () => {
      delete win.memoraOpenTab;
    };
  }, [openProModal]);

  useEffect(() => {
    autoSaveRef.current = settings.autoSaveDeviceMedia;
    const win = window as Window & {
      MemoraNative?: {
        setAutoSaveEnabled?: (enabled: boolean) => void;
        onMediaReady?: () => void;
      };
    };
    try {
      win.MemoraNative?.setAutoSaveEnabled?.(settings.autoSaveDeviceMedia);
      if (settings.autoSaveDeviceMedia && loaded && user) {
        win.MemoraNative?.onMediaReady?.();
      }
    } catch {
      // ignore older APK without setAutoSaveEnabled
    }
  }, [settings.autoSaveDeviceMedia, loaded, user]);

  useEffect(() => {
    photosRef.current = photos;
    setCloudPhotoCount(photos.filter((p) => p.mediaType !== "video").length);
  }, [photos, setCloudPhotoCount]);

  useEffect(() => {
    albumsRef.current = albums;
  }, [albums]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let mounted = true;
    loadLibrary().then((data) => {
      if (!mounted) return;
      setPhotos(data.photos);
      setAlbums(data.albums);
      setLoaded(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const reportCloudError = useCallback(
    (err: unknown, fallback: string) => {
      console.error(fallback, err);
      const raw = err instanceof Error ? err.message : "";
      if (raw.toLowerCase().includes("quota exceeded")) {
        showToast("Cloud sync quota reached for today.");
        return;
      }
      showToast(fallback);
    },
    [showToast]
  );

  const pullFromCloud = useCallback(
    async (uid: string, quiet = false) => {
      setSyncing(true);
      setSyncStatus("Checking cloud library...");
      try {
        const cloud = await fetchCloudLibrary(uid, limits.cloudPhotosMax);
        setCloudPhotoCount(cloud.photos.length);
        const localById = new Map(photosRef.current.map((p) => [p.id, p]));
        const mergedPhotos: PhotoRecord[] = [];
        const cloudIds = new Set<string>();
        const newFromCloud: PhotoRecord[] = [];
        let eagerBlobFetches = 0;

        for (const cp of cloud.photos) {
          cloudIds.add(cp.id);
          const local = localById.get(cp.id);
          if (local && local.src) {
            mergedPhotos.push({
              ...local,
              title: cp.title,
              sceneCategory: cp.sceneCategory,
              sceneDescription: cp.sceneDescription,
              tags: cp.tags,
              mood: cp.mood,
              timeOfDay: cp.timeOfDay,
              setting: cp.setting,
              dominantColor: cp.dominantColor,
              favorite: cp.favorite,
              albumIds: cp.albumIds,
              analyzed: cp.analyzed,
            });
          } else {
            let src = cp.imageUrl ?? "";
            let thumbSrc = cp.imageUrl ?? "";
            if (!src && cp.hasBlob && eagerBlobFetches < 120) {
              eagerBlobFetches += 1;
              const blob = await fetchPhotoBlob(uid, cp.id);
              if (blob) {
                src = blob.dataUrl;
                thumbSrc = blob.thumbDataUrl;
              }
            }
            if (!src) continue;
            const hydrated: PhotoRecord = {
              id: cp.id,
              title: cp.title,
              src,
              thumbSrc: thumbSrc || src,
              mimeType: cp.mimeType,
              width: cp.width,
              height: cp.height,
              fileSize: cp.fileSize,
              sceneCategory: cp.sceneCategory,
              sceneDescription: cp.sceneDescription,
              tags: cp.tags,
              mood: cp.mood,
              timeOfDay: cp.timeOfDay,
              setting: cp.setting,
              dominantColor: cp.dominantColor,
              favorite: cp.favorite,
              albumIds: cp.albumIds,
              dateTaken: cp.dateTaken,
              uploadedAt: cp.uploadedAt,
              isSample: cp.isSample,
              analyzed: cp.analyzed,
            };
            mergedPhotos.push(hydrated);
            newFromCloud.push(hydrated);
          }
        }

        for (const lp of photosRef.current) {
          if (!cloudIds.has(lp.id)) {
            mergedPhotos.push(lp);
          }
        }
        mergedPhotos.sort((a, b) => b.uploadedAt - a.uploadedAt);

        const albumMap = new Map<string, AlbumRecord>();
        for (const la of albumsRef.current) albumMap.set(la.id, la);
        for (const ca of cloud.albums) albumMap.set(ca.id, ca);
        const mergedAlbums = Array.from(albumMap.values()).sort(
          (a, b) => b.createdAt - a.createdAt
        );

        setPhotos(mergedPhotos);
        setAlbums(mergedAlbums);
        void savePhotosBulk(mergedPhotos);
        for (const a of cloud.albums) void saveAlbum(a);

        setLastSyncedAt(Date.now());
        if (cloud.photos.length === 0 && cloud.albums.length === 0) {
          setSyncStatus("Cloud account connected. Tap Back up to save this device's library.");
        } else if (newFromCloud.length > 0) {
          setSyncStatus(`Synced ${newFromCloud.length} new photo(s) from your cloud account.`);
          if (!quiet) showToast(`Synced ${newFromCloud.length} photos from cloud`);
        } else {
          setSyncStatus(
            `Up to date (${cloud.photos.length} cloud photos, ${cloud.albums.length} albums).`
          );
          if (!quiet) showToast("Library is up to date");
        }
      } catch (err) {
        setSyncStatus("Could not refresh from cloud.");
        if (!quiet) reportCloudError(err, "Cloud refresh failed");
      } finally {
        setSyncing(false);
      }
    },
    [limits.cloudPhotosMax, reportCloudError, setCloudPhotoCount, showToast]
  );

  // Pull cloud library once per verified signed-in user session
  useEffect(() => {
    if (!authReady || !loaded) return;
    if (!user) {
      pulledUidRef.current = null;
      return;
    }
    if (!user.emailVerified) return;
    if (pulledUidRef.current === user.uid) return;
    pulledUidRef.current = user.uid;
    void pullFromCloud(user.uid, true);
  }, [authReady, loaded, user, pullFromCloud]);

  const handleSyncLocalToCloud = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    setSyncing(true);
    setSyncStatus("Starting backup...");
    try {
      const { uploadedPhotos, uploadedAlbums, skippedByLimit } = await syncLocalLibraryToCloud(
        user,
        photosRef.current,
        albumsRef.current,
        (msg) => setSyncStatus(msg),
        effectiveCloudQuality,
        limits.cloudPhotosMax
      );
      setLastSyncedAt(Date.now());
      if (skippedByLimit > 0) {
        setSyncStatus(
          `Backed up ${uploadedPhotos} photo(s). ${skippedByLimit} skipped — Free plan backs up up to ${limits.cloudPhotosMax} photos.`
        );
        showToast(`Free limit (${limits.cloudPhotosMax} cloud photos) reached`);
        openProModal("cloud-limit");
      } else if (uploadedPhotos === 0 && uploadedAlbums === 0) {
        setSyncStatus("Everything on this device is already backed up.");
        showToast("Already backed up to cloud");
      } else {
        setSyncStatus(
          `Backed up ${uploadedPhotos} photo(s) and ${uploadedAlbums} album(s).`
        );
        showToast(`Backed up ${uploadedPhotos} photos to cloud`);
        notifyBackupSuccess(uploadedPhotos, uploadedAlbums, settingsRef.current);
      }
    } catch (err) {
      setSyncStatus("Backup paused. Check connection and try again.");
      reportCloudError(err, "Could not complete cloud backup");
    } finally {
      setSyncing(false);
    }
  }, [user, effectiveCloudQuality, limits.cloudPhotosMax, openProModal, reportCloudError, showToast]);

  const activeLightboxPhoto = lightboxPhotoId
    ? photos.find((p) => p.id === lightboxPhotoId) ?? null
    : null;

  const handlePhotoAdded = useCallback(
    (photo: PhotoRecord) => {
      const existingPhotoCount = photosRef.current.filter((p) => p.mediaType !== "video").length;
      setPhotos((prev) => [photo, ...prev]);
      void savePhoto(photo);
      if (canCloudSync && user && photo.mediaType !== "video") {
        if (existingPhotoCount >= limits.cloudPhotosMax) {
          showToast(
            `Saved locally — Free cloud backup limit (${limits.cloudPhotosMax} photos) reached`
          );
          return;
        }
        const createPromise = createCloudPhotoWithBlob(
          user.uid,
          photo,
          effectiveCloudQuality
        )
          .then(() => setLastSyncedAt(Date.now()))
          .catch((err) => reportCloudError(err, "Saved locally (cloud sync failed)"))
          .finally(() => {
            pendingCreatesRef.current.delete(photo.id);
          });
        pendingCreatesRef.current.set(photo.id, createPromise);
      }
    },
    [canCloudSync, user, effectiveCloudQuality, limits.cloudPhotosMax, reportCloudError, showToast]
  );

  const handleUpdatePhoto = useCallback(
    (updated: PhotoRecord) => {
      const previous = photosRef.current.find((p) => p.id === updated.id);
      setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      void savePhoto(updated);

      if (canCloudSync && user && previous && updated.mediaType !== "video") {
        const favoriteChanged = previous.favorite !== updated.favorite;
        const albumsChanged =
          previous.albumIds.join("|") !== updated.albumIds.join("|");
        const sceneChanged =
          previous.title !== updated.title ||
          previous.sceneCategory !== updated.sceneCategory ||
          previous.sceneDescription !== updated.sceneDescription ||
          previous.mood !== updated.mood ||
          previous.timeOfDay !== updated.timeOfDay ||
          previous.setting !== updated.setting ||
          previous.dominantColor !== updated.dominantColor ||
          previous.analyzed !== updated.analyzed ||
          previous.tags.join("|") !== updated.tags.join("|");

        const pendingCreate = pendingCreatesRef.current.get(updated.id);
        const runUpdates = async () => {
          if (pendingCreate) await pendingCreate;
          if (favoriteChanged) {
            await updateCloudPhotoFavorite(user.uid, updated.id, updated.favorite).catch((err) =>
              reportCloudError(err, "Could not sync favorite")
            );
          }
          if (albumsChanged) {
            await updateCloudPhotoAlbums(user.uid, updated.id, updated.albumIds).catch((err) =>
              reportCloudError(err, "Could not sync album change")
            );
          }
          if (sceneChanged) {
            await updateCloudPhotoScene(user.uid, updated).catch((err) =>
              reportCloudError(err, "Could not sync scene details")
            );
          }
        };
        void runUpdates();
      }
    },
    [canCloudSync, user, reportCloudError]
  );

  const handleToggleFavorite = useCallback(
    (id: string) => {
      setPhotos((prev) => {
        const next = prev.map((p) => (p.id === id ? { ...p, favorite: !p.favorite } : p));
        const changed = next.find((p) => p.id === id);
        if (changed) {
          void savePhoto(changed);
          if (canCloudSync && user && changed.mediaType !== "video") {
            void updateCloudPhotoFavorite(user.uid, changed.id, changed.favorite).catch((err) =>
              reportCloudError(err, "Could not sync favorite")
            );
          }
        }
        return next;
      });
    },
    [canCloudSync, user, reportCloudError]
  );

  const handleFavoriteMany = useCallback(
    (ids: string[], favorite: boolean) => {
      const idSet = new Set(ids);
      setPhotos((prev) => {
        const updated: PhotoRecord[] = [];
        const next = prev.map((p) => {
          if (!idSet.has(p.id)) return p;
          const copy = { ...p, favorite };
          updated.push(copy);
          return copy;
        });
        void savePhotosBulk(updated);
        if (canCloudSync && user) {
          for (const item of updated) {
            if (item.mediaType === "video") continue;
            void updateCloudPhotoFavorite(user.uid, item.id, item.favorite).catch((err) =>
              reportCloudError(err, "Could not sync favorites")
            );
          }
        }
        return next;
      });
      showToast(`Updated ${ids.length} ${ids.length === 1 ? "item" : "items"}`);
    },
    [canCloudSync, user, reportCloudError, showToast]
  );

  const handleDeleteMany = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      const cloudIds = photosRef.current
        .filter((p) => idSet.has(p.id) && p.mediaType !== "video")
        .map((p) => p.id);
      setPhotos((prev) => prev.filter((p) => !idSet.has(p.id)));
      void deletePhotosByIds(ids);
      if (canCloudSync && user && cloudIds.length > 0) {
        void deleteCloudPhotos(user.uid, cloudIds).catch((err) =>
          reportCloudError(err, "Could not remove from cloud")
        );
      }
      if (lightboxPhotoId && idSet.has(lightboxPhotoId)) {
        setLightboxPhotoId(null);
      }
      showToast(`Deleted ${ids.length} ${ids.length === 1 ? "item" : "items"}`);
    },
    [canCloudSync, user, lightboxPhotoId, reportCloudError, showToast]
  );

  const handleAddManyToAlbum = useCallback(
    (photoIds: string[], albumId: string) => {
      const idSet = new Set(photoIds);
      setPhotos((prev) => {
        const changed: PhotoRecord[] = [];
        const next = prev.map((p) => {
          if (!idSet.has(p.id) || p.albumIds.includes(albumId)) return p;
          const copy = { ...p, albumIds: [...p.albumIds, albumId] };
          changed.push(copy);
          return copy;
        });
        void savePhotosBulk(changed);
        if (canCloudSync && user) {
          for (const item of changed) {
            if (item.mediaType === "video") continue;
            void updateCloudPhotoAlbums(user.uid, item.id, item.albumIds).catch((err) =>
              reportCloudError(err, "Could not sync album membership")
            );
          }
        }
        return next;
      });
      const albumName = albums.find((a) => a.id === albumId)?.name ?? "album";
      showToast(`Added to ${albumName}`);
    },
    [albums, canCloudSync, user, reportCloudError, showToast]
  );

  const handleCreateAlbum = useCallback(
    (name: string, description: string, initialPhotoIds: string[] = []) => {
      const newAlbum: AlbumRecord = {
        id: `album-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        description,
        createdAt: Date.now(),
        coverPhotoId: initialPhotoIds[0],
      };
      setAlbums((prev) => [newAlbum, ...prev]);
      void saveAlbum(newAlbum);
      if (canCloudSync && user) {
        void createCloudAlbum(user.uid, newAlbum).catch((err) =>
          reportCloudError(err, "Could not sync new album")
        );
      }

      if (initialPhotoIds.length > 0) {
        const idSet = new Set(initialPhotoIds);
        setPhotos((prev) => {
          const changed: PhotoRecord[] = [];
          const next = prev.map((p) => {
            if (!idSet.has(p.id)) return p;
            const copy = {
              ...p,
              albumIds: p.albumIds.includes(newAlbum.id)
                ? p.albumIds
                : [...p.albumIds, newAlbum.id],
            };
            changed.push(copy);
            return copy;
          });
          void savePhotosBulk(changed);
          if (canCloudSync && user) {
            for (const item of changed) {
              if (item.mediaType === "video") continue;
              void updateCloudPhotoAlbums(user.uid, item.id, item.albumIds).catch((err) =>
                reportCloudError(err, "Could not sync album photos")
              );
            }
          }
          return next;
        });
      }
      showToast(`Created album "${name}"`);
    },
    [canCloudSync, user, reportCloudError, showToast]
  );

  const handleRenameAlbum = useCallback(
    (id: string, name: string, description: string) => {
      setAlbums((prev) => {
        const next = prev.map((a) => (a.id === id ? { ...a, name, description } : a));
        const changed = next.find((a) => a.id === id);
        if (changed) {
          void saveAlbum(changed);
          if (canCloudSync && user) {
            void updateCloudAlbum(user.uid, changed).catch((err) =>
              reportCloudError(err, "Could not sync album rename")
            );
          }
        }
        return next;
      });
    },
    [canCloudSync, user, reportCloudError]
  );

  const handleDeleteAlbum = useCallback(
    (id: string) => {
      setAlbums((prev) => prev.filter((a) => a.id !== id));
      void deleteAlbumById(id);
      if (canCloudSync && user) {
        void deleteCloudAlbum(user.uid, id).catch((err) =>
          reportCloudError(err, "Could not delete album from cloud")
        );
      }
      setPhotos((prev) => {
        const changed: PhotoRecord[] = [];
        const next = prev.map((p) => {
          if (!p.albumIds.includes(id)) return p;
          const copy = { ...p, albumIds: p.albumIds.filter((a) => a !== id) };
          changed.push(copy);
          return copy;
        });
        void savePhotosBulk(changed);
        if (canCloudSync && user) {
          for (const item of changed) {
            if (item.mediaType === "video") continue;
            void updateCloudPhotoAlbums(user.uid, item.id, item.albumIds).catch((err) =>
              reportCloudError(err, "Could not sync album removal")
            );
          }
        }
        return next;
      });
      showToast("Album deleted");
    },
    [canCloudSync, user, reportCloudError, showToast]
  );

  const handleSetAlbumPhotos = useCallback(
    (albumId: string, photoIds: string[]) => {
      const targetSet = new Set(photoIds);
      setPhotos((prev) => {
        const changed: PhotoRecord[] = [];
        const next = prev.map((p) => {
          const has = p.albumIds.includes(albumId);
          const shouldHave = targetSet.has(p.id);
          if (has === shouldHave) return p;
          const copy = {
            ...p,
            albumIds: shouldHave
              ? [...p.albumIds, albumId]
              : p.albumIds.filter((id) => id !== albumId),
          };
          changed.push(copy);
          return copy;
        });
        void savePhotosBulk(changed);
        if (canCloudSync && user) {
          for (const item of changed) {
            if (item.mediaType === "video") continue;
            void updateCloudPhotoAlbums(user.uid, item.id, item.albumIds).catch((err) =>
              reportCloudError(err, "Could not sync album photos")
            );
          }
        }
        return next;
      });
      showToast("Album updated");
    },
    [canCloudSync, user, reportCloudError, showToast]
  );

  const handleReanalyzePhoto = useCallback(
    async (photo: PhotoRecord) => {
      if (!canUseAiTag(plan)) {
        openProModal("ai-tags");
        return;
      }
      recordAiTag();
      const { imageBase64, mimeType } = await imageSrcToAnalysisBase64(photo.src);
      let result;
      try {
        result = await analyzePhotoScene(imageBase64, mimeType);
        if (result.usage) syncUsageFromServer(result.usage);
      } catch (err) {
        if (err instanceof PlanApiError) {
          if (err.usage) syncUsageFromServer(err.usage);
          void refreshPlanStatus();
          openProModal("ai-tags");
          return;
        }
        throw err;
      }
      const updated: PhotoRecord = {
        ...photo,
        title: result.title,
        sceneCategory: result.sceneCategory,
        sceneDescription: result.sceneDescription,
        tags: result.tags,
        mood: result.mood,
        timeOfDay: result.timeOfDay,
        setting: result.setting,
        dominantColor: result.dominantColor || photo.dominantColor,
        analyzed: true,
        analysisError: undefined,
      };
      handleUpdatePhoto(updated);
      showToast(`Updated scene: ${result.sceneCategory}`);
    },
    [plan, openProModal, recordAiTag, syncUsageFromServer, refreshPlanStatus, handleUpdatePhoto, showToast]
  );

  const handleReanalyzeMany = useCallback(
    async (ids: string[]) => {
      if (!isPro) {
        openProModal("batch-reindex");
        return;
      }
      showToast(`Indexing ${ids.length} ${ids.length === 1 ? "photo" : "photos"}...`);
      let successCount = 0;
      for (const id of ids) {
        const photo = photosRef.current.find((p) => p.id === id);
        if (!photo) continue;
        try {
          await handleReanalyzePhoto(photo);
          successCount += 1;
        } catch (err) {
          console.error("Batch re-index failed:", err);
        }
      }
      if (successCount === 0) {
        showToast("Could not re-index photos. Check connection.");
      } else {
        showToast(`Indexed ${successCount} of ${ids.length} photos`);
      }
    },
    [isPro, openProModal, handleReanalyzePhoto, showToast]
  );

  // Auto-import and auto-save any images shared into Memora from Android Share Sheet
  const importingSharedRef = useRef(false);
  useEffect(() => {
    if (!loaded || !user) return;
    const drainIncoming = async () => {
      if (importingSharedRef.current) return;
      const params = new URLSearchParams(window.location.search);
      const sharedParam = params.get("shared");
      if (!sharedParam) return;

      importingSharedRef.current = true;
      try {
        // Remove ?shared=... immediately so reloads don't re-trigger
        params.delete("shared");
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", nextUrl);

        if (sharedParam === "error") {
          showToast("Could not import shared image.");
          return;
        }

        const incoming = await consumeSharedImages();
        if (incoming.length === 0) return;

        const today = new Date().toISOString().slice(0, 10);
        const createdPhotos: PhotoRecord[] = [];
        const analysisJobs: Array<{ photo: PhotoRecord; analysisDataUrl: string }> = [];

        for (const item of incoming) {
          try {
            const processed = await processUploadedFile(item.file);
            const id = `shared-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const photo: PhotoRecord = {
              id,
              title: item.title?.trim() || cleanTitleFromFilename(item.file.name || "Shared Photo"),
              src: processed.displayDataUrl,
              thumbSrc: processed.thumbDataUrl,
              mimeType: processed.mimeType,
              width: processed.width,
              height: processed.height,
              fileSize: item.file.size,
              sceneCategory: "Everyday",
              sceneDescription: "Shared to Memora and saved automatically.",
              tags: ["shared"],
              mood: "calm",
              timeOfDay: "midday",
              setting: "indoor",
              dominantColor: processed.dominantColor,
              favorite: false,
              albumIds: [],
              dateTaken: today,
              uploadedAt: Date.now(),
              analyzed: false,
            };
            handlePhotoAdded(photo);
            createdPhotos.push(photo);
            if (settings.autoIndexOnUpload) {
              analysisJobs.push({ photo, analysisDataUrl: processed.analysisDataUrl });
            }
          } catch (err) {
            console.error("Failed to process shared image:", err);
          }
        }

        if (createdPhotos.length > 0) {
          setActiveTab("photos");
          showToast(
            createdPhotos.length === 1
              ? "Auto-saved shared photo to Memora"
              : `Auto-saved ${createdPhotos.length} shared photos to Memora`
          );
        }

        for (const job of analysisJobs) {
          if (!canUseAiTag(plan)) {
            showToast(`Saved locally — ${limits.aiTagsPerDay}/day free AI tag limit reached`);
            break;
          }
          recordAiTag();
          try {
            const { imageBase64, mimeType } = await imageSrcToAnalysisBase64(job.analysisDataUrl);
            const result = await analyzePhotoScene(imageBase64, mimeType);
            handleUpdatePhoto({
              ...job.photo,
              title: result.title || job.photo.title,
              sceneCategory: result.sceneCategory,
              sceneDescription: result.sceneDescription,
              tags: result.tags,
              mood: result.mood,
              timeOfDay: result.timeOfDay,
              setting: result.setting,
              dominantColor: result.dominantColor,
              analyzed: true,
              analysisError: undefined,
            });
          } catch (err) {
            console.warn("Shared image background indexing failed:", err);
          }
        }
      } finally {
        importingSharedRef.current = false;
      }
    };

    void drainIncoming();
  }, [loaded, user, plan, limits.aiTagsPerDay, recordAiTag, handlePhotoAdded, handleUpdatePhoto, settings.autoIndexOnUpload, showToast]);

  // Native Android (Kotlin WebView) auto-save bridge for Screenshots, Downloads, and WhatsApp images
  useEffect(() => {
    if (!loaded || !user) return;

    const IMPORTED_KEYS_STORAGE = "memora:native-imported-keys";
    const readImportedKeys = (): string[] => {
      try {
        const raw = localStorage.getItem(IMPORTED_KEYS_STORAGE);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : [];
      } catch {
        return [];
      }
    };
    const saveImportedKey = (key: string) => {
      try {
        const existing = readImportedKeys();
        if (existing.includes(key)) return;
        const next = [...existing, key].slice(-2000);
        localStorage.setItem(IMPORTED_KEYS_STORAGE, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
    };

    type NativeBridge = {
      onMediaReady?: () => void;
      onMediaImported?: (sourceKey: string, ok: boolean) => void;
      onVideoImported?: (sourceKey: string, ok: boolean) => void;
    };

    interface NativeImportPayload {
      sourceKey?: string;
      name?: string;
      mimeType?: string;
      dataBase64?: string;
      folder?: string;
      takenAt?: number;
    }

    interface NativeVideoImportPayload {
      sourceKey?: string;
      mediaId?: number | string;
      name?: string;
      mimeType?: string;
      streamUrl?: string;
      posterBase64?: string;
      width?: number;
      height?: number;
      durationSec?: number;
      fileSize?: number;
      folder?: string;
      takenAt?: number;
      isNew?: boolean;
    }

    const win = window as Window & {
      MemoraNative?: NativeBridge;
      memoraImportMedia?: (payload: NativeImportPayload) => Promise<boolean>;
      memoraImportVideo?: (payload: NativeVideoImportPayload) => Promise<boolean>;
    };

    win.memoraImportMedia = async (payload: NativeImportPayload) => {
      const sourceKey = typeof payload?.sourceKey === "string" ? payload.sourceKey.trim() : "";
      const notify = (ok: boolean) => {
        if (sourceKey) {
          try {
            win.MemoraNative?.onMediaImported?.(sourceKey, ok);
          } catch {
            // ignore bridge error
          }
        }
      };

      try {
        if (!autoSaveRef.current) {
          notify(false);
          return false;
        }
        if (sourceKey && readImportedKeys().includes(sourceKey)) {
          notify(true);
          return true;
        }
        const mimeType =
          typeof payload?.mimeType === "string" && payload.mimeType.startsWith("image/")
            ? payload.mimeType
            : "image/jpeg";
        const rawBase64 = typeof payload?.dataBase64 === "string" ? payload.dataBase64 : "";
        if (!rawBase64 || rawBase64.length > 20_000_000) {
          notify(false);
          return false;
        }

        const cleanBase64 = rawBase64.includes(",")
          ? rawBase64.slice(rawBase64.indexOf(",") + 1)
          : rawBase64;
        const binary = atob(cleanBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        const fileName =
          typeof payload?.name === "string" && payload.name.trim()
            ? payload.name.trim()
            : `auto-saved-${Date.now()}.jpg`;
        const file = new File([bytes], fileName, { type: mimeType });
        const processed = await processUploadedFile(file);

        const takenMs =
          typeof payload?.takenAt === "number" && Number.isFinite(payload.takenAt) && payload.takenAt > 0
            ? payload.takenAt
            : Date.now();
        const dateTaken = new Date(takenMs).toISOString().slice(0, 10);
        const folderTag =
          typeof payload?.folder === "string" && payload.folder.trim()
            ? payload.folder.trim().toLowerCase().slice(0, 24)
            : "";
        const id = `auto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const photo: PhotoRecord = {
          id,
          title: cleanTitleFromFilename(fileName),
          src: processed.displayDataUrl,
          thumbSrc: processed.thumbDataUrl,
          mimeType: processed.mimeType,
          width: processed.width,
          height: processed.height,
          fileSize: file.size,
          sceneCategory: "Everyday",
          sceneDescription: folderTag
            ? `Auto-saved from ${folderTag}.`
            : "Auto-saved from device gallery.",
          tags: Array.from(new Set(["auto-saved", ...(folderTag ? [folderTag] : [])])),
          mood: "calm",
          timeOfDay: "midday",
          setting: "indoor",
          dominantColor: processed.dominantColor,
          favorite: false,
          albumIds: [],
          dateTaken,
          uploadedAt: Date.now(),
          analyzed: false,
        };

        handlePhotoAdded(photo);
        if (sourceKey) saveImportedKey(sourceKey);
        notify(true);
        showToast(folderTag ? `Auto-saved from ${folderTag}` : "Auto-saved new photo");
        notifyAutoSaveQueued(folderTag || undefined, settingsRef.current);

        if (settings.autoIndexOnUpload && canUseAiTag(plan)) {
          recordAiTag();
          void (async () => {
            try {
              const { imageBase64, mimeType: analysisMime } = await imageSrcToAnalysisBase64(
                processed.analysisDataUrl
              );
              const result = await analyzePhotoScene(imageBase64, analysisMime);
              handleUpdatePhoto({
                ...photo,
                title: result.title || photo.title,
                sceneCategory: result.sceneCategory,
                sceneDescription: result.sceneDescription,
                tags: Array.from(new Set([...result.tags, ...(folderTag ? [folderTag] : [])])).slice(0, 12),
                mood: result.mood,
                timeOfDay: result.timeOfDay,
                setting: result.setting,
                dominantColor: result.dominantColor,
                analyzed: true,
                analysisError: undefined,
              });
            } catch (err) {
              console.warn("Auto-saved image background indexing failed:", err);
            }
          })();
        }
        return true;
      } catch (err) {
        console.warn("Native media import failed:", err);
        notify(false);
        return false;
      }
    };

    win.memoraImportVideo = async (payload: NativeVideoImportPayload) => {
      const sourceKey = typeof payload?.sourceKey === "string" ? payload.sourceKey.trim() : "";
      const notify = (ok: boolean) => {
        if (sourceKey) {
          try {
            win.MemoraNative?.onVideoImported?.(sourceKey, ok);
          } catch {
            // ignore bridge error
          }
        }
      };

      try {
        if (!autoSaveRef.current) {
          notify(false);
          return false;
        }
        const mediaId = String(payload?.mediaId ?? "").trim();
        const streamUrl = typeof payload?.streamUrl === "string" ? payload.streamUrl.trim() : "";
        if (!mediaId || !streamUrl || !streamUrl.startsWith(window.location.origin)) {
          notify(false);
          return false;
        }

        const id = `native-video-${mediaId}`;
        if (photosRef.current.some((p) => p.id === id)) {
          if (sourceKey) saveImportedKey(sourceKey);
          notify(true);
          return true;
        }

        const rawPoster = typeof payload?.posterBase64 === "string" ? payload.posterBase64 : "";
        if (!rawPoster || rawPoster.length > 5_000_000) {
          notify(false);
          return false;
        }
        const posterDataUrl = rawPoster.startsWith("data:")
          ? rawPoster
          : `data:image/jpeg;base64,${rawPoster}`;

        const mimeType =
          typeof payload?.mimeType === "string" && payload.mimeType.startsWith("video/")
            ? payload.mimeType
            : "video/mp4";
        const fileName =
          typeof payload?.name === "string" && payload.name.trim()
            ? payload.name.trim()
            : `video-${mediaId}.mp4`;
        const takenMs =
          typeof payload?.takenAt === "number" && Number.isFinite(payload.takenAt) && payload.takenAt > 0
            ? payload.takenAt
            : Date.now();
        const dateTaken = new Date(takenMs).toISOString().slice(0, 10);
        const folderTag =
          typeof payload?.folder === "string" && payload.folder.trim()
            ? payload.folder.trim().toLowerCase().slice(0, 24)
            : "";
        const durationSec =
          typeof payload?.durationSec === "number" && Number.isFinite(payload.durationSec)
            ? Math.max(0, payload.durationSec)
            : 0;
        const width =
          typeof payload?.width === "number" && payload.width > 0 ? Math.round(payload.width) : 640;
        const height =
          typeof payload?.height === "number" && payload.height > 0 ? Math.round(payload.height) : 360;
        const fileSize =
          typeof payload?.fileSize === "number" && payload.fileSize > 0
            ? Math.round(payload.fileSize)
            : 0;

        const videoRecord: PhotoRecord = {
          id,
          title: cleanTitleFromFilename(fileName),
          src: posterDataUrl,
          thumbSrc: posterDataUrl,
          mimeType,
          width,
          height,
          fileSize,
          sceneCategory: "Everyday",
          sceneDescription: folderTag
            ? `Video from ${folderTag} on this device.`
            : "Video from this device.",
          tags: Array.from(new Set(["video", "auto-saved", ...(folderTag ? [folderTag] : [])])),
          mood: "calm",
          timeOfDay: "midday",
          setting: "indoor",
          dominantColor: "#334155",
          favorite: false,
          albumIds: [],
          dateTaken,
          uploadedAt: takenMs,
          analyzed: false,
          mediaType: "video",
          duration: durationSec,
          nativeVideoUrl: streamUrl,
        };

        handlePhotoAdded(videoRecord);
        if (sourceKey) saveImportedKey(sourceKey);
        notify(true);

        if (payload?.isNew) {
          showToast(folderTag ? `Added video from ${folderTag}` : "Added new video");
          notifyAutoSaveQueued(folderTag || undefined, settingsRef.current);
          if (settings.autoIndexOnUpload && canUseAiTag(plan)) {
            recordAiTag();
            void (async () => {
              try {
                const { imageBase64, mimeType: analysisMime } = await imageSrcToAnalysisBase64(
                  posterDataUrl
                );
                const result = await analyzePhotoScene(imageBase64, analysisMime);
                handleUpdatePhoto({
                  ...videoRecord,
                  title: result.title || videoRecord.title,
                  sceneCategory: result.sceneCategory,
                  sceneDescription: result.sceneDescription,
                  tags: Array.from(
                    new Set(["video", ...result.tags, ...(folderTag ? [folderTag] : [])])
                  ).slice(0, 14),
                  mood: result.mood,
                  timeOfDay: result.timeOfDay,
                  setting: result.setting,
                  dominantColor: result.dominantColor || videoRecord.dominantColor,
                  analyzed: true,
                  analysisError: undefined,
                });
              } catch (err) {
                console.warn("Auto-saved video background indexing failed:", err);
              }
            })();
          }
        }
        return true;
      } catch (err) {
        console.warn("Native video import failed:", err);
        notify(false);
        return false;
      }
    };

    try {
      win.MemoraNative?.onMediaReady?.();
    } catch {
      // ignore bridge error
    }

    return () => {
      delete win.memoraImportMedia;
      delete win.memoraImportVideo;
    };
  }, [loaded, user, plan, recordAiTag, handlePhotoAdded, handleUpdatePhoto, settings.autoIndexOnUpload, showToast]);

  const handleSearchWithPrompt = useCallback((prompt: string) => {
    setPendingSearchQuery(prompt);
    setActiveTab("search");
  }, []);

  const handleRestoreSamples = useCallback(async () => {
    const data = await resetDemoLibrary();
    setPhotos(data.photos);
    setAlbums(data.albums);
    showToast("Sample photo roll loaded");
  }, [showToast]);

  // Native-style splash screen while auth state initializes (matches index.html splash)
  if (!authReady) {
    return (
      <div
        role="status"
        aria-label="Opening Memora"
        className="fixed inset-0 bg-[#F7F7F8] dark:bg-[#0B0D12] flex flex-col items-center justify-center pt-safe pb-safe"
      >
        <div className="flex flex-col items-center gap-4">
          <div className="rounded-[16px] shadow-[0_12px_32px_rgba(17,17,20,0.12)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.55)]">
            <BrandLogo size={72} />
          </div>
          <p className="font-display text-[22px] font-bold tracking-[-0.025em] text-zinc-900">
            Memora
          </p>
        </div>
        <div className="fixed inset-x-0 bottom-[max(env(safe-area-inset-bottom,0px),48px)] flex justify-center">
          <div className="relative h-[3px] w-28 overflow-hidden rounded-full bg-black/12 dark:bg-white/15">
            <span className="splash-progress-bar bg-[#111114] dark:bg-[#F4F4F6]" />
          </div>
        </div>
      </div>
    );
  }

  // Mandatory Login / Sign-Up Gate on first launch or after sign out
  if (!user) {
    return <AuthGateScreen />;
  }

  const userInitial = (user.displayName ?? user.email ?? "M").slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#F7F7F8] text-zinc-900">
      {/* Desktop Top Bar: 3-zone contract */}
      <header className="hidden md:block sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveTab("photos")}
            className="whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BrandLogo size={28} withWordmark />
          </button>

          <nav aria-label="Primary navigation" className="flex items-center gap-7">
            {NAV_ITEMS.map(({ id, label }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-900"
                  }`}
                >
                  {label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-blue-600" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {!isNativeApp && (
              <>
                <button
                  type="button"
                  onClick={() => openProModal("general")}
                  aria-label="Memora Pro"
                  title="Memora Pro"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  aria-label="Help and support"
                  title="Help & Support"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLegalTab("privacy");
                    setLegalOpen(true);
                  }}
                  aria-label="Privacy and legal"
                  title="Privacy & Terms"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleThemeQuick}
                  aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                  title={resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
                >
                  {resolvedTheme === "dark" ? (
                    <Sun className="h-4 w-4" />
                  ) : (
                    <Moon className="h-4 w-4" />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings and account"
              title="Settings"
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {user.photoURL && !avatarFailed ? (
                <img
                  src={user.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-[11px] font-semibold text-white">
                  {userInitial}
                </span>
              )}
              <Settings className="h-3.5 w-3.5 text-zinc-500" />
            </button>

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              Add Media
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Top Bar with safe-area breathing room */}
      <header className="md:hidden sticky top-0 z-30 border-b border-zinc-200/80 bg-white/95 backdrop-blur-md pt-[max(env(safe-area-inset-top,0px),12px)]">
        <div className="flex h-[56px] items-center justify-between gap-2 px-4">
          <button
            type="button"
            onClick={() => setActiveTab("photos")}
            className="whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BrandLogo size={26} withWordmark />
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isNativeApp && (
              <>
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  aria-label="Help and support"
                  title="Help"
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  <HelpCircle className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openProModal("general")}
                  aria-label="Memora Pro"
                  title="Memora Pro"
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLegalTab("privacy");
                    setLegalOpen(true);
                  }}
                  aria-label="Privacy and legal"
                  title="Privacy & Terms"
                  className="hidden sm:inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleThemeQuick}
                  aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                  title={resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
                  className="hidden sm:inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  {resolvedTheme === "dark" ? (
                    <Sun className="h-4 w-4" />
                  ) : (
                    <Moon className="h-4 w-4" />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings and account"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 cursor-pointer"
            >
              {user.photoURL && !avatarFailed ? (
                <img
                  src={user.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <Settings className="h-4 w-4 text-zinc-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              aria-label="Add photos or videos"
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>
      </header>

      <main
        className="mx-auto max-w-7xl px-4 pt-5 pb-24 sm:px-6 md:pb-12 md:pt-7 lg:px-8"
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          if (
            lightboxPhotoId ||
            photoMenuId ||
            uploadOpen ||
            settingsOpen ||
            helpOpen ||
            legalOpen ||
            gallery3DOpen
          ) {
            swipeStartRef.current = null;
            return;
          }
          const target = e.target as HTMLElement | null;
          const interactive = target?.closest(
            "input, textarea, select, [data-no-swipe], [contenteditable='true']"
          );
          let inHorizScroll = false;
          let node = target;
          while (node && node !== e.currentTarget) {
            if (node.scrollWidth > node.clientWidth + 8) {
              const style = window.getComputedStyle(node);
              if (style.overflowX === "auto" || style.overflowX === "scroll") {
                inHorizScroll = true;
                break;
              }
            }
            node = node.parentElement;
          }
          const touch = e.touches[0];
          swipeStartRef.current = {
            x: touch.clientX,
            y: touch.clientY,
            ignored: Boolean(interactive || inHorizScroll),
          };
        }}
        onTouchEnd={(e) => {
          const start = swipeStartRef.current;
          swipeStartRef.current = null;
          if (!start || start.ignored || e.changedTouches.length !== 1) return;
          if (
            lightboxPhotoId ||
            photoMenuId ||
            uploadOpen ||
            settingsOpen ||
            helpOpen ||
            legalOpen ||
            gallery3DOpen
          ) {
            return;
          }
          const touch = e.changedTouches[0];
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
          const idx = NAV_ITEMS.findIndex((item) => item.id === activeTab);
          if (idx === -1) return;
          const nextIdx = dx < 0 ? idx + 1 : idx - 1;
          if (nextIdx >= 0 && nextIdx < NAV_ITEMS.length) {
            setActiveTab(NAV_ITEMS[nextIdx].id);
            window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
          }
        }}
      >
        <PWAInstallBanner />
        {!loaded ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 pt-8">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-[4/3] w-full rounded-xl bg-zinc-200/70 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <>
            {activeTab === "photos" && (
              <PhotosView
                photos={photos}
                albums={albums}
                onOpenPhoto={(photo) => setLightboxPhotoId(photo.id)}
                onToggleFavorite={handleToggleFavorite}
                onDeleteMany={handleDeleteMany}
                onFavoriteMany={handleFavoriteMany}
                onAddManyToAlbum={handleAddManyToAlbum}
                onReanalyzeMany={handleReanalyzeMany}
                onOpenUpload={() => setUploadOpen(true)}
                onRestoreSamples={handleRestoreSamples}
                onCreateAlbumAndAdd={(name, ids) => handleCreateAlbum(name, "", ids)}
                onShowToast={showToast}
                onLongPressPhoto={(photo) => setPhotoMenuId(photo.id)}
                selectRequest={selectRequest}
              />
            )}

            {activeTab === "scenes" && (
              <ScenesView
                photos={photos}
                onOpenPhoto={(photo) => setLightboxPhotoId(photo.id)}
                onToggleFavorite={handleToggleFavorite}
                onSearchWithPrompt={handleSearchWithPrompt}
                onSaveAsAlbum={(name, ids) =>
                  handleCreateAlbum(name, `Grouped from ${name} scene`, ids)
                }
                onOpen3D={() => setGallery3DOpen(true)}
                onLongPressPhoto={(photo) => setPhotoMenuId(photo.id)}
              />
            )}

            {activeTab === "search" && (
              <SearchView
                photos={photos}
                initialQuery={pendingSearchQuery}
                onConsumeInitialQuery={() => setPendingSearchQuery(undefined)}
                onOpenPhoto={(photo) => setLightboxPhotoId(photo.id)}
                onToggleFavorite={handleToggleFavorite}
                onSaveResultsAsAlbum={(name, ids) =>
                  handleCreateAlbum(name, `Saved from scene search`, ids)
                }
                onLongPressPhoto={(photo) => setPhotoMenuId(photo.id)}
              />
            )}

            {activeTab === "ask" && (
              <AskView
                photos={photos}
                onOpenPhoto={(photo) => setLightboxPhotoId(photo.id)}
                userId={user?.uid}
                isVerifiedUser={Boolean(user?.emailVerified)}
              />
            )}

            {activeTab === "albums" && (
              <AlbumsView
                albums={albums}
                photos={photos}
                onCreateAlbum={(name, desc, initialIds) =>
                  handleCreateAlbum(name, desc, initialIds)
                }
                onRenameAlbum={handleRenameAlbum}
                onDeleteAlbum={handleDeleteAlbum}
                onSetAlbumPhotos={handleSetAlbumPhotos}
                onOpenPhoto={(photo) => setLightboxPhotoId(photo.id)}
                onToggleFavorite={handleToggleFavorite}
                onLongPressPhoto={(photo) => setPhotoMenuId(photo.id)}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-200/90 bg-white/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 min-h-[64px]">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 py-2 cursor-pointer transition-colors ${
                  active ? "text-blue-600" : "text-zinc-500"
                }`}
              >
                <Icon className="h-[20px] w-[20px] shrink-0" strokeWidth={active ? 2.25 : 1.75} />
                <span className="max-w-full truncate text-[10.5px] leading-tight font-medium tracking-tight">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {gallery3DOpen && (
        <SpatialGallery3D
          photos={photos}
          onClose={() => setGallery3DOpen(false)}
          onOpenPhoto={(photo) => setLightboxPhotoId(photo.id)}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        photos={photos}
        albums={albums}
        syncing={syncing}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        onSyncLocalToCloud={handleSyncLocalToCloud}
        onPullFromCloud={async () => {
          if (user && user.emailVerified) await pullFromCloud(user.uid, false);
        }}
        onRestoreSamples={handleRestoreSamples}
        onShowToast={showToast}
      />

      <UploadSheet
        open={uploadOpen}
        autoIndex={settings.autoIndexOnUpload}
        onClose={() => setUploadOpen(false)}
        onPhotoAdded={handlePhotoAdded}
        onPhotoUpdated={handleUpdatePhoto}
      />

      <LightboxModal
        photo={activeLightboxPhoto}
        allPhotos={photos}
        albums={albums}
        onClose={() => setLightboxPhotoId(null)}
        onSelectPhoto={(photo) => setLightboxPhotoId(photo.id)}
        onToggleFavorite={handleToggleFavorite}
        onUpdatePhoto={handleUpdatePhoto}
        onDeletePhoto={(id) => handleDeleteMany([id])}
        onReanalyzePhoto={handleReanalyzePhoto}
        onAddPhotoCopy={handlePhotoAdded}
        onShowToast={showToast}
      />

      <PhotoActionSheet
        photo={photoMenuId ? photos.find((p) => p.id === photoMenuId) ?? null : null}
        albums={albums}
        onClose={() => setPhotoMenuId(null)}
        onOpen={(photo) => setLightboxPhotoId(photo.id)}
        onToggleFavorite={handleToggleFavorite}
        onDelete={(id) => handleDeleteMany([id])}
        onAddToAlbum={(photoId, albumId) => handleAddManyToAlbum([photoId], albumId)}
        onCreateAlbumAndAdd={(name, ids) => handleCreateAlbum(name, "", ids)}
        onReanalyze={(photo) => {
          void handleReanalyzePhoto(photo);
        }}
        onStartSelect={
          activeTab === "photos"
            ? (photoId) => setSelectRequest({ photoId, nonce: Date.now() })
            : undefined
        }
        onShowToast={showToast}
      />

      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onOpenLegal={(tab) => {
          setLegalTab(tab);
          setLegalOpen(true);
        }}
      />

      <LegalModal
        open={legalOpen}
        initialTab={legalTab}
        onClose={() => setLegalOpen(false)}
      />

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
