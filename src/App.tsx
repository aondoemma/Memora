import { useCallback, useEffect, useState } from "react";
import { FolderOpen, Images, Layers, MessageSquare, Search, Upload } from "lucide-react";
import { analyzePhotoScene } from "./lib/api";
import { imageSrcToAnalysisBase64 } from "./lib/imageUtils";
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
import { AlbumsView } from "./components/AlbumsView";
import { AskView } from "./components/AskView";
import { BrandLogo } from "./components/BrandLogo";
import { LightboxModal } from "./components/LightboxModal";
import { PhotosView } from "./components/PhotosView";
import { OfflineIndicator, PWAInstallBanner } from "./components/PWAInstallButton";
import { ScenesView } from "./components/ScenesView";
import { SearchView } from "./components/SearchView";
import { SpatialGallery3D } from "./components/SpatialGallery3D";
import { UploadSheet } from "./components/UploadSheet";

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Images }> = [
  { id: "photos", label: "Photos", icon: Images },
  { id: "scenes", label: "Scenes", icon: Layers },
  { id: "search", label: "Search", icon: Search },
  { id: "ask", label: "Ask", icon: MessageSquare },
  { id: "albums", label: "Albums", icon: FolderOpen },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("photos");
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [albums, setAlbums] = useState<AlbumRecord[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [gallery3DOpen, setGallery3DOpen] = useState(false);
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);
  const [pendingSearchQuery, setPendingSearchQuery] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);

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

  const activeLightboxPhoto = lightboxPhotoId
    ? photos.find((p) => p.id === lightboxPhotoId) ?? null
    : null;

  const handlePhotoAdded = useCallback((photo: PhotoRecord) => {
    setPhotos((prev) => [photo, ...prev]);
    void savePhoto(photo);
  }, []);

  const handleUpdatePhoto = useCallback((updated: PhotoRecord) => {
    setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    void savePhoto(updated);
  }, []);

  const handleToggleFavorite = useCallback((id: string) => {
    setPhotos((prev) => {
      const next = prev.map((p) => (p.id === id ? { ...p, favorite: !p.favorite } : p));
      const changed = next.find((p) => p.id === id);
      if (changed) void savePhoto(changed);
      return next;
    });
  }, []);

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
        return next;
      });
      showToast(`Updated ${ids.length} ${ids.length === 1 ? "photo" : "photos"}`);
    },
    [showToast]
  );

  const handleDeleteMany = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      setPhotos((prev) => prev.filter((p) => !idSet.has(p.id)));
      void deletePhotosByIds(ids);
      if (lightboxPhotoId && idSet.has(lightboxPhotoId)) {
        setLightboxPhotoId(null);
      }
      showToast(`Deleted ${ids.length} ${ids.length === 1 ? "photo" : "photos"}`);
    },
    [lightboxPhotoId, showToast]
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
        return next;
      });
      const albumName = albums.find((a) => a.id === albumId)?.name ?? "album";
      showToast(`Added to ${albumName}`);
    },
    [albums, showToast]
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
          return next;
        });
      }
      showToast(`Created album "${name}"`);
    },
    [showToast]
  );

  const handleRenameAlbum = useCallback((id: string, name: string, description: string) => {
    setAlbums((prev) => {
      const next = prev.map((a) => (a.id === id ? { ...a, name, description } : a));
      const changed = next.find((a) => a.id === id);
      if (changed) void saveAlbum(changed);
      return next;
    });
  }, []);

  const handleDeleteAlbum = useCallback(
    (id: string) => {
      setAlbums((prev) => prev.filter((a) => a.id !== id));
      void deleteAlbumById(id);
      setPhotos((prev) => {
        const changed: PhotoRecord[] = [];
        const next = prev.map((p) => {
          if (!p.albumIds.includes(id)) return p;
          const copy = { ...p, albumIds: p.albumIds.filter((a) => a !== id) };
          changed.push(copy);
          return copy;
        });
        void savePhotosBulk(changed);
        return next;
      });
      showToast("Album deleted");
    },
    [showToast]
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
        return next;
      });
      showToast("Album updated");
    },
    [showToast]
  );

  const handleReanalyzePhoto = useCallback(
    async (photo: PhotoRecord) => {
      const { imageBase64, mimeType } = await imageSrcToAnalysisBase64(photo.src);
      const result = await analyzePhotoScene(imageBase64, mimeType);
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
    [handleUpdatePhoto, showToast]
  );

  const handleReanalyzeMany = useCallback(
    async (ids: string[]) => {
      showToast(`Indexing ${ids.length} ${ids.length === 1 ? "photo" : "photos"}...`);
      let successCount = 0;
      for (const id of ids) {
        const photo = photos.find((p) => p.id === id);
        if (!photo) continue;
        try {
          await handleReanalyzePhoto(photo);
          successCount += 1;
        } catch (err) {
          console.error("Batch re-index failed:", err);
        }
      }
      if (successCount === 0) {
        showToast("Could not re-index photos. Check Settings > Secrets.");
      } else {
        showToast(`Indexed ${successCount} of ${ids.length} photos`);
      }
    },
    [photos, handleReanalyzePhoto, showToast]
  );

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

  return (
    <div className="min-h-screen bg-[#F7F7F8] text-zinc-900">
      {/* Desktop Top Bar: 3-zone contract */}
      <header className="hidden md:block sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6 lg:px-8">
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

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            Add Photos
          </button>
        </div>
      </header>

      {/* Mobile Top Bar (52px) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] border-b border-zinc-200/80 bg-white/90 backdrop-blur-md px-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setActiveTab("photos")}
          className="whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BrandLogo size={26} withWordmark />
        </button>
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          aria-label="Add photos"
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Upload className="h-3.5 w-3.5" />
          Add
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-5 pb-24 sm:px-6 md:pb-12 md:pt-7 lg:px-8">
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
              />
            )}

            {activeTab === "ask" && (
              <AskView
                photos={photos}
                onOpenPhoto={(photo) => setLightboxPhotoId(photo.id)}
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
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (64px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-200/90 bg-white/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active ? "text-blue-600" : "text-zinc-500"
                }`}
              >
                <Icon className="h-[20px] w-[20px]" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[10.5px] font-medium tracking-tight">{label}</span>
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

      <UploadSheet
        open={uploadOpen}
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
