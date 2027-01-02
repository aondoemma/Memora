import { useMemo, useState } from "react";
import { ArrowLeft, Box, FolderPlus, Search, Image as ImageIcon } from "lucide-react";
import type { PhotoRecord, SceneCategory } from "../types";
import { PhotoTile } from "./PhotoTile";

interface ScenesViewProps {
  photos: PhotoRecord[];
  onOpenPhoto: (photo: PhotoRecord) => void;
  onToggleFavorite: (id: string) => void;
  onSearchWithPrompt: (query: string) => void;
  onSaveAsAlbum: (name: string, photoIds: string[]) => void;
  onOpen3D: () => void;
  onLongPressPhoto?: (photo: PhotoRecord) => void;
}

interface SceneGroup {
  category: SceneCategory;
  photos: PhotoRecord[];
  times: string[];
  moods: string[];
}

export function ScenesView({
  photos,
  onOpenPhoto,
  onToggleFavorite,
  onSearchWithPrompt,
  onSaveAsAlbum,
  onOpen3D,
  onLongPressPhoto,
}: ScenesViewProps) {
  const [activeCategory, setActiveCategory] = useState<SceneCategory | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(new Set());

  const groups = useMemo<SceneGroup[]>(() => {
    const map = new Map<SceneCategory, PhotoRecord[]>();
    for (const photo of photos) {
      const list = map.get(photo.sceneCategory) ?? [];
      list.push(photo);
      map.set(photo.sceneCategory, list);
    }

    return Array.from(map.entries())
      .map(([category, list]) => {
        const sorted = [...list].sort((a, b) => b.uploadedAt - a.uploadedAt);
        const times = Array.from(new Set(sorted.map((p) => p.timeOfDay))).slice(0, 2);
        const moods = Array.from(new Set(sorted.map((p) => p.mood))).slice(0, 2);
        return { category, photos: sorted, times, moods };
      })
      .sort((a, b) => b.photos.length - a.photos.length);
  }, [photos]);

  const timeGroups = useMemo(() => {
    const map = new Map<string, PhotoRecord[]>();
    for (const photo of photos) {
      const key = photo.timeOfDay;
      const list = map.get(key) ?? [];
      list.push(photo);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [photos]);

  const activeGroup = activeCategory
    ? groups.find((g) => g.category === activeCategory) ?? null
    : null;

  const markBroken = (id: string) => {
    setBrokenThumbs((prev) => new Set(prev).add(id));
  };

  if (activeGroup) {
    return (
      <section className="space-y-6 pb-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveCategory(null);
                setSavedNotice(null);
              }}
              aria-label="Back to scenes"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-white border border-zinc-200 text-zinc-800 hover:bg-zinc-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
                {activeGroup.category}
              </h1>
              <p className="text-sm text-zinc-500 tabular-nums">
                {activeGroup.photos.length} {activeGroup.photos.length === 1 ? "photo" : "photos"}
                {activeGroup.times.length > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    {activeGroup.times.join(", ")}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSearchWithPrompt(activeGroup.category)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-white border border-zinc-200 px-3.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
              Search Similar
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveAsAlbum(
                  activeGroup.category,
                  activeGroup.photos.map((p) => p.id)
                );
                setSavedNotice(`Saved "${activeGroup.category}" to Albums`);
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Save as Album
            </button>
          </div>
        </div>

        {savedNotice && (
          <p className="text-xs font-medium text-blue-700 bg-blue-50 rounded-xl px-3.5 py-2.5">
            {savedNotice}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
          {activeGroup.photos.map((photo) => (
            <PhotoTile
              key={photo.id}
              photo={photo}
              onOpen={onOpenPhoto}
              onToggleFavorite={onToggleFavorite}
              onLongPress={onLongPressPhoto}
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-8 pb-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
            Scenes
          </h1>
          <p className="mt-1 text-sm text-zinc-500 tabular-nums">
            {groups.length} {groups.length === 1 ? "scene" : "scenes"} discovered across {photos.length}{" "}
            {photos.length === 1 ? "photo" : "photos"}
          </p>
        </div>

        {photos.length > 0 && (
          <button
            type="button"
            onClick={onOpen3D}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Box className="h-4 w-4" />
            Explore in 3D
          </button>
        )}
      </div>

      {groups.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white px-6 py-16 text-center">
          <p className="text-sm font-medium text-zinc-900">No scenes grouped yet</p>
          <p className="mt-1 text-xs text-zinc-500">
            Upload photos to automatically organize them by setting, subject, and lighting.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => {
            const cover = group.photos[0];
            const showCollage = group.photos.length >= 4;
            return (
              <button
                key={group.category}
                type="button"
                onClick={() => setActiveCategory(group.category)}
                className="group text-left overflow-hidden rounded-2xl bg-white border border-zinc-200/90 hover:border-zinc-300 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-200">
                  {showCollage ? (
                    <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-0.5 bg-white">
                      {group.photos.slice(0, 4).map((item) => (
                        <div key={item.id} className="overflow-hidden bg-zinc-200">
                          {!brokenThumbs.has(item.id) ? (
                            <img
                              src={item.thumbSrc || item.src}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              onError={() => markBroken(item.id)}
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div
                              className="flex h-full w-full items-center justify-center text-white"
                              style={{ backgroundColor: item.dominantColor }}
                            >
                              <ImageIcon className="h-5 w-5 opacity-80" />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : !brokenThumbs.has(cover.id) ? (
                    <img
                      src={cover.thumbSrc || cover.src}
                      alt={cover.sceneDescription || cover.title}
                      referrerPolicy="no-referrer"
                      onError={() => markBroken(cover.id)}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div
                      className="flex h-full w-full items-center justify-center text-white"
                      style={{ backgroundColor: cover.dominantColor }}
                    >
                      <ImageIcon className="h-7 w-7 opacity-80" />
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-4 pb-3.5 pt-10">
                    <h2 className="text-lg font-semibold tracking-tight text-white">
                      {group.category}
                    </h2>
                    <p className="mt-0.5 text-xs text-white/85 tabular-nums">
                      {group.photos.length} {group.photos.length === 1 ? "photo" : "photos"}
                      {group.moods.length > 0 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          {group.moods.join(", ")}
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {timeGroups.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="border-b border-zinc-200 pb-2">
            <h2 className="text-base font-semibold tracking-tight text-zinc-900">
              Browse by lighting
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {timeGroups.map(([timeLabel, list]) => {
              const preview = list[0];
              return (
                <button
                  key={timeLabel}
                  type="button"
                  onClick={() => onSearchWithPrompt(`${timeLabel} light`)}
                  className="group overflow-hidden rounded-xl border border-zinc-200/90 bg-white text-left hover:border-zinc-300 transition-colors cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-200">
                    {!brokenThumbs.has(`t-${preview.id}`) ? (
                      <img
                        src={preview.thumbSrc || preview.src}
                        alt={timeLabel}
                        referrerPolicy="no-referrer"
                        onError={() => markBroken(`t-${preview.id}`)}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div
                        className="h-full w-full"
                        style={{ backgroundColor: preview.dominantColor }}
                      />
                    )}
                  </div>
                  <div className="px-3 py-2">
                    <p className="truncate text-sm font-medium capitalize text-zinc-900">
                      {timeLabel}
                    </p>
                    <p className="text-xs text-zinc-500 tabular-nums">
                      {list.length} {list.length === 1 ? "photo" : "photos"}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
