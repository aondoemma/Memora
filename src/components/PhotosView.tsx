import { useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  FolderPlus,
  Heart,
  LayoutGrid,
  Grid3X3,
  Loader2,
  Lock,
  Share2,
  Trash2,
  Upload,
  X,
  RefreshCw,
} from "lucide-react";
import type { AlbumRecord, PhotoRecord } from "../types";
import { usePlan } from "../contexts/PlanContext";
import { useSettings } from "../contexts/SettingsContext";
import { formatMonthHeading } from "../lib/imageUtils";
import { sharePhotosNative } from "../lib/shareUtils";
import { PhotoTile } from "./PhotoTile";
import { ProMiniBanner } from "./ProMiniBanner";

interface PhotosViewProps {
  photos: PhotoRecord[];
  albums: AlbumRecord[];
  onOpenPhoto: (photo: PhotoRecord) => void;
  onToggleFavorite: (id: string) => void;
  onDeleteMany: (ids: string[]) => void;
  onFavoriteMany: (ids: string[], favorite: boolean) => void;
  onAddManyToAlbum: (photoIds: string[], albumId: string) => void;
  onReanalyzeMany: (ids: string[]) => void;
  onOpenUpload: () => void;
  onRestoreSamples: () => void;
  onCreateAlbumAndAdd: (name: string, photoIds: string[]) => void;
  onShowToast?: (message: string) => void;
  onLongPressPhoto?: (photo: PhotoRecord) => void;
  selectRequest?: { photoId: string; nonce: number } | null;
}

type LibraryFilter = "all" | "videos" | "favorites" | "unindexed";

function formatMediaBreakdown(items: PhotoRecord[]): string {
  let photosCount = 0;
  let videosCount = 0;
  for (const item of items) {
    if (item.mediaType === "video") videosCount += 1;
    else photosCount += 1;
  }
  const parts: string[] = [];
  if (photosCount > 0 || videosCount === 0) {
    parts.push(`${photosCount} ${photosCount === 1 ? "photo" : "photos"}`);
  }
  if (videosCount > 0) {
    parts.push(`${videosCount} ${videosCount === 1 ? "video" : "videos"}`);
  }
  return parts.join(" · ");
}

export function PhotosView({
  photos,
  albums,
  onOpenPhoto,
  onToggleFavorite,
  onDeleteMany,
  onFavoriteMany,
  onAddManyToAlbum,
  onReanalyzeMany,
  onOpenUpload,
  onRestoreSamples,
  onCreateAlbumAndAdd,
  onShowToast,
  onLongPressPhoto,
  selectRequest,
}: PhotosViewProps) {
  const { settings } = useSettings();
  const { isPro, openProModal } = usePlan();
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [compactOverride, setCompactOverride] = useState<boolean | null>(null);
  const compact = compactOverride ?? settings.defaultGridDensity === "compact";
  const setCompact = (updater: (v: boolean) => boolean) => {
    setCompactOverride((prev) => {
      const current = prev ?? settings.defaultGridDensity === "compact";
      return updater(current);
    });
  };
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showAlbumMenu, setShowAlbumMenu] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!selectRequest) return;
    setSelectMode(true);
    setSelectedIds(new Set([selectRequest.photoId]));
  }, [selectRequest]);

  const unindexedCount = useMemo(
    () => photos.filter((p) => !p.analyzed).length,
    [photos]
  );

  const favoriteCount = useMemo(
    () => photos.filter((p) => p.favorite).length,
    [photos]
  );

  const filteredPhotos = useMemo(() => {
    if (filter === "videos") return photos.filter((p) => p.mediaType === "video");
    if (filter === "favorites") return photos.filter((p) => p.favorite);
    if (filter === "unindexed") return photos.filter((p) => !p.analyzed);
    return photos;
  }, [photos, filter]);

  const summaryBreakdown = useMemo(() => formatMediaBreakdown(photos), [photos]);

  const grouped = useMemo(() => {
    const sorted = [...filteredPhotos].sort((a, b) =>
      b.dateTaken.localeCompare(a.dateTaken) || b.uploadedAt - a.uploadedAt
    );
    if (!settings.showDateHeaders) {
      return [["All Media", sorted] as [string, PhotoRecord[]]];
    }
    const map = new Map<string, PhotoRecord[]>();
    for (const photo of sorted) {
      const heading = formatMonthHeading(photo.dateTaken);
      const list = map.get(heading) ?? [];
      list.push(photo);
      map.set(heading, list);
    }
    return Array.from(map.entries());
  }, [filteredPhotos, settings.showDateHeaders]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exitSelect = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
    setShowAlbumMenu(false);
    setConfirmDelete(false);
    setNewAlbumName("");
  };

  const selectedArray = Array.from(selectedIds);

  const handleCreateQuickAlbum = () => {
    const trimmed = newAlbumName.trim();
    if (!trimmed || selectedArray.length === 0) return;
    onCreateAlbumAndAdd(trimmed, selectedArray);
    exitSelect();
  };

  if (photos.length === 0) {
    return (
      <section className="mx-auto flex max-w-lg flex-col items-center justify-center px-6 py-20 text-center">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-zinc-200 text-zinc-700">
          <Upload className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Your library is empty
        </h1>
        <p className="mt-2 text-sm text-zinc-500 leading-relaxed">
          Add photos or videos from your device and Memora will keep them together here and group them by scene.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenUpload}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" />
            Add Media
          </button>
          <button
            type="button"
            onClick={onRestoreSamples}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-white border border-zinc-200 px-5 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Load Sample Roll
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6 pb-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
            All
          </h1>
          <p className="mt-1 text-sm text-zinc-500 tabular-nums">
            {summaryBreakdown}
            <span aria-hidden="true"> · </span>
            {favoriteCount} {favoriteCount === 1 ? "favorite" : "favorites"}
            {unindexedCount > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-blue-600">{unindexedCount} awaiting scene index</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex max-w-full items-center overflow-x-auto rounded-xl bg-zinc-200/70 p-1">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`min-h-[36px] rounded-lg px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === "all"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter("videos")}
              className={`min-h-[36px] rounded-lg px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === "videos"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              Videos
            </button>
            <button
              type="button"
              onClick={() => setFilter("favorites")}
              className={`min-h-[36px] rounded-lg px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === "favorites"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              Favorites
            </button>
            {unindexedCount > 0 && (
              <button
                type="button"
                onClick={() => setFilter("unindexed")}
                className={`min-h-[36px] rounded-lg px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filter === "unindexed"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Unindexed
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setCompact((v) => !v)}
            aria-label={compact ? "Switch to spacious grid" : "Switch to compact grid"}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
          >
            {compact ? <LayoutGrid className="h-4 w-4" /> : <Grid3X3 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
            className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              selectMode
                ? "border-zinc-900 bg-zinc-900 text-white"
                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
            }`}
          >
            {selectMode ? <X className="h-3.5 w-3.5" /> : <CheckSquare className="h-3.5 w-3.5" />}
            {selectMode ? "Done" : "Select"}
          </button>
        </div>
      </div>

      <ProMiniBanner />

      {selectMode && (
        <div className="sticky top-[56px] md:top-[68px] z-20 rounded-2xl border border-zinc-200 bg-white/95 backdrop-blur-md p-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 px-1">
              <span className="text-sm font-medium text-zinc-900 tabular-nums">
                {selectedArray.length} selected
              </span>
              <button
                type="button"
                onClick={() => {
                  if (selectedArray.length === filteredPhotos.length) {
                    setSelectedIds(new Set());
                  } else {
                    setSelectedIds(new Set(filteredPhotos.map((p) => p.id)));
                  }
                }}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                {selectedArray.length === filteredPhotos.length ? "Clear all" : "Select all"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={selectedArray.length === 0 || sharing}
                onClick={async () => {
                  const chosen = photos.filter((p) => selectedIds.has(p.id));
                  if (chosen.length === 0) return;
                  setSharing(true);
                  try {
                    const res = await sharePhotosNative(chosen);
                    if (res.message && onShowToast) onShowToast(res.message);
                    if (res.status === "shared" || res.status === "downloaded") exitSelect();
                  } finally {
                    setSharing(false);
                  }
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-200 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                {sharing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                Share
              </button>
              <button
                type="button"
                disabled={selectedArray.length === 0}
                onClick={() => setShowAlbumMenu((v) => !v)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-200 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Album
              </button>
              <button
                type="button"
                disabled={selectedArray.length === 0}
                onClick={() => {
                  onFavoriteMany(selectedArray, true);
                  exitSelect();
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-200 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Heart className="h-3.5 w-3.5" />
                Favorite
              </button>
              <button
                type="button"
                disabled={selectedArray.length === 0}
                onClick={() => {
                  if (!isPro) {
                    openProModal("batch-reindex");
                    return;
                  }
                  onReanalyzeMany(selectedArray);
                  exitSelect();
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-200 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                {isPro ? (
                  <RefreshCw className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-zinc-400" />
                )}
                Re-index
              </button>
              {!confirmDelete ? (
                <button
                  type="button"
                  disabled={selectedArray.length === 0}
                  onClick={() => setConfirmDelete(true)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteMany(selectedArray);
                    exitSelect();
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Confirm Delete ({selectedArray.length})
                </button>
              )}
            </div>
          </div>

          {showAlbumMenu && selectedArray.length > 0 && (
            <div className="mt-3 border-t border-zinc-200 pt-3">
              <p className="mb-2 text-xs font-medium text-zinc-500">Add selected items to an album</p>
              <div className="flex flex-wrap gap-2">
                {albums.map((album) => (
                  <button
                    key={album.id}
                    type="button"
                    onClick={() => {
                      onAddManyToAlbum(selectedArray, album.id);
                      exitSelect();
                    }}
                    className="min-h-[38px] rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {album.name}
                  </button>
                ))}
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  type="text"
                  value={newAlbumName}
                  onChange={(e) => setNewAlbumName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleCreateQuickAlbum()}
                  placeholder="Or create a new album..."
                  className="min-h-[40px] flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCreateQuickAlbum}
                  disabled={!newAlbumName.trim()}
                  className="min-h-[40px] rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Create &amp; Add
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {filteredPhotos.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center">
          <p className="text-sm font-medium text-zinc-900">
            {filter === "videos"
              ? "No videos yet"
              : filter === "favorites"
                ? "No favorites yet"
                : "No unindexed items yet"}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {filter === "videos"
              ? "Videos you add appear here right alongside your photos in All."
              : filter === "favorites"
                ? "Tap the heart on any photo or video to keep it close."
                : "All of your photos and videos have been indexed by scene."}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {filter === "videos" && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                Add Video
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilter("all")}
              className="min-h-[40px] rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white hover:bg-zinc-800 cursor-pointer"
            >
              Show all
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {grouped.map(([heading, items]) => (
            <div key={heading} className="space-y-3">
              {settings.showDateHeaders && (
                <div className="flex items-baseline justify-between border-b border-zinc-200/80 pb-2">
                  <h2 className="text-base font-semibold tracking-tight text-zinc-900">
                    {heading}
                  </h2>
                  <span className="text-xs text-zinc-500 tabular-nums">
                    {formatMediaBreakdown(items)}
                  </span>
                </div>
              )}

              <div
                className={
                  compact
                    ? "grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 sm:gap-2"
                    : "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 sm:gap-4"
                }
              >
                {items.map((photo) => (
                  <PhotoTile
                    key={photo.id}
                    photo={photo}
                    aspectClass={compact ? "aspect-square" : "aspect-[4/3]"}
                    compact={compact}
                    selectMode={selectMode}
                    selected={selectedIds.has(photo.id)}
                    onOpen={onOpenPhoto}
                    onToggleSelect={toggleSelect}
                    onToggleFavorite={onToggleFavorite}
                    onLongPress={onLongPressPhoto}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
