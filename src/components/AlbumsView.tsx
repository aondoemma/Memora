import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  FolderOpen,
  Layers,
  Loader2,
  Lock,
  Plus,
  Trash2,
  X,
  Image as ImageIcon,
} from "lucide-react";
import { usePlan } from "../contexts/PlanContext";
import { useLongPress } from "../hooks/useLongPress";
import { generateSmartAlbums, PlanApiError } from "../lib/api";
import type { AlbumRecord, PhotoRecord, SmartAlbumSuggestion } from "../types";
import { AlbumActionSheet } from "./ActionSheet";
import { PhotoTile } from "./PhotoTile";

interface AlbumCardProps {
  album: AlbumRecord;
  list: PhotoRecord[];
  brokenThumbs: Set<string>;
  onMarkBroken: (id: string) => void;
  onOpen: (album: AlbumRecord) => void;
  onLongPress: (album: AlbumRecord) => void;
}

function AlbumCard({
  album,
  list,
  brokenThumbs,
  onMarkBroken,
  onOpen,
  onLongPress,
}: AlbumCardProps) {
  const cover = list[0];
  const { handlers, consumeLongPressClick } = useLongPress({
    onLongPress: () => onLongPress(album),
  });

  return (
    <button
      type="button"
      onClick={() => {
        if (consumeLongPressClick()) return;
        onOpen(album);
      }}
      {...handlers}
      className="group overflow-hidden rounded-2xl border border-zinc-200/90 bg-white text-left hover:border-zinc-300 transition-colors cursor-pointer select-none"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100">
        {list.length >= 4 ? (
          <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-0.5 bg-white">
            {list.slice(0, 4).map((p) => (
              <img
                key={p.id}
                src={p.thumbSrc || p.src}
                alt={p.title}
                draggable={false}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ))}
          </div>
        ) : cover && !brokenThumbs.has(cover.id) ? (
          <img
            src={cover.thumbSrc || cover.src}
            alt={cover.title}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => onMarkBroken(cover.id)}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-zinc-400">
            <ImageIcon className="h-8 w-8" />
          </div>
        )}
      </div>
      <div className="px-4 py-3.5">
        <h2 className="truncate text-base font-semibold text-zinc-900">
          {album.name}
        </h2>
        <p className="mt-0.5 truncate text-xs text-zinc-500 tabular-nums">
          {list.length} {list.length === 1 ? "photo" : "photos"}
          {album.description && (
            <>
              <span aria-hidden="true"> · </span>
              {album.description}
            </>
          )}
        </p>
      </div>
    </button>
  );
}

interface AlbumsViewProps {
  albums: AlbumRecord[];
  photos: PhotoRecord[];
  onCreateAlbum: (name: string, description: string, initialPhotoIds?: string[]) => void;
  onRenameAlbum: (id: string, name: string, description: string) => void;
  onDeleteAlbum: (id: string) => void;
  onSetAlbumPhotos: (albumId: string, photoIds: string[]) => void;
  onOpenPhoto: (photo: PhotoRecord) => void;
  onToggleFavorite: (id: string) => void;
  onLongPressPhoto?: (photo: PhotoRecord) => void;
}

export function AlbumsView({
  albums,
  photos,
  onCreateAlbum,
  onRenameAlbum,
  onDeleteAlbum,
  onSetAlbumPhotos,
  onOpenPhoto,
  onToggleFavorite,
  onLongPressPhoto,
}: AlbumsViewProps) {
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const [showPicker, setShowPicker] = useState(false);
  const [pickerIds, setPickerIds] = useState<Set<string>>(new Set());
  const [editingDetails, setEditingDetails] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(new Set());

  const { isPro, openProModal } = usePlan();
  const [generatingSmart, setGeneratingSmart] = useState(false);
  const [smartSuggestions, setSmartSuggestions] = useState<SmartAlbumSuggestion[]>([]);
  const [smartError, setSmartError] = useState<string | null>(null);
  const [menuAlbumId, setMenuAlbumId] = useState<string | null>(null);

  const photoMap = useMemo(() => {
    const map = new Map<string, PhotoRecord>();
    for (const p of photos) map.set(p.id, p);
    return map;
  }, [photos]);

  const handleGenerateSmart = async () => {
    if (!isPro) {
      openProModal("smart-albums");
      return;
    }
    if (photos.length < 2 || generatingSmart) return;
    setGeneratingSmart(true);
    setSmartError(null);
    try {
      const results = await generateSmartAlbums(
        photos,
        albums.map((a) => a.name)
      );
      setSmartSuggestions(results);
      if (results.length === 0) {
        setSmartError("No new themes found right now. Add more photos or try again later.");
      }
    } catch (err) {
      if (err instanceof PlanApiError) {
        openProModal("smart-albums");
      }
      setSmartError(err instanceof Error ? err.message : "Could not generate smart albums.");
    } finally {
      setGeneratingSmart(false);
    }
  };

  const photosByAlbum = useMemo(() => {
    const map = new Map<string, PhotoRecord[]>();
    for (const album of albums) map.set(album.id, []);
    for (const photo of photos) {
      for (const id of photo.albumIds) {
        const list = map.get(id);
        if (list) list.push(photo);
      }
    }
    return map;
  }, [albums, photos]);

  const activeAlbum = activeAlbumId
    ? albums.find((a) => a.id === activeAlbumId) ?? null
    : null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateAlbum(trimmed, newDesc.trim());
    setNewName("");
    setNewDesc("");
    setShowCreate(false);
  };

  if (activeAlbum) {
    const albumPhotos = photosByAlbum.get(activeAlbum.id) ?? [];

    return (
      <section className="space-y-6 pb-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveAlbumId(null);
                setShowPicker(false);
                setEditingDetails(false);
                setConfirmDelete(false);
              }}
              aria-label="Back to albums"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-white border border-zinc-200 text-zinc-800 hover:bg-zinc-50 cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              {editingDetails ? (
                <div className="flex flex-col gap-2 max-w-md">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="min-h-[40px] rounded-lg border border-zinc-300 bg-white px-3 text-base font-semibold text-zinc-900 focus:border-blue-600 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Short description..."
                    className="min-h-[38px] rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-700 focus:border-blue-600 focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (editName.trim()) {
                          onRenameAlbum(activeAlbum.id, editName.trim(), editDesc.trim());
                        }
                        setEditingDetails(false);
                      }}
                      className="min-h-[36px] rounded-lg bg-zinc-900 px-3 text-xs font-medium text-white cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingDetails(false)}
                      className="min-h-[36px] rounded-lg px-3 text-xs font-medium text-zinc-600 hover:text-zinc-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
                    {activeAlbum.name}
                  </h1>
                  <p className="mt-0.5 text-sm text-zinc-500 tabular-nums">
                    {albumPhotos.length} {albumPhotos.length === 1 ? "photo" : "photos"}
                    {activeAlbum.description && (
                      <>
                        <span aria-hidden="true"> · </span>
                        {activeAlbum.description}
                      </>
                    )}
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPickerIds(new Set(albumPhotos.map((p) => p.id)));
                setShowPicker(true);
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Manage Photos
            </button>
            <button
              type="button"
              onClick={() => {
                setEditName(activeAlbum.name);
                setEditDesc(activeAlbum.description);
                setEditingDetails(true);
              }}
              className="min-h-[42px] rounded-xl border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              Edit Details
            </button>
            {!confirmDelete ? (
              <button
                type="button"
                aria-label="Delete album"
                onClick={() => setConfirmDelete(true)}
                className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:text-red-600 hover:border-red-200 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onDeleteAlbum(activeAlbum.id);
                  setActiveAlbumId(null);
                  setConfirmDelete(false);
                }}
                className="min-h-[42px] rounded-xl bg-red-600 px-3.5 text-xs font-medium text-white hover:bg-red-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                Confirm Delete
              </button>
            )}
          </div>
        </div>

        {showPicker && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-zinc-900">
                Select photos for {activeAlbum.name}
              </p>
              <button
                type="button"
                onClick={() => setShowPicker(false)}
                aria-label="Close picker"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 max-h-[320px] overflow-y-auto pr-1">
              {photos.map((photo) => {
                const selected = pickerIds.has(photo.id);
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => {
                      setPickerIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(photo.id)) next.delete(photo.id);
                        else next.add(photo.id);
                        return next;
                      });
                    }}
                    className={`relative aspect-square overflow-hidden rounded-lg cursor-pointer ${
                      selected ? "ring-2 ring-blue-600 ring-offset-1" : "opacity-80 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={photo.thumbSrc || photo.src}
                      alt={photo.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <span
                      className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full border ${
                        selected
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-white/90 bg-black/30 text-transparent"
                      }`}
                    >
                      <Check className="h-3 w-3 stroke-[2.75]" />
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-zinc-200 pt-3">
              <span className="text-xs text-zinc-500 tabular-nums">
                {pickerIds.size} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPicker(false)}
                  className="min-h-[38px] rounded-lg px-3 text-xs font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSetAlbumPhotos(activeAlbum.id, Array.from(pickerIds));
                    setShowPicker(false);
                  }}
                  className="min-h-[38px] rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  Save Album
                </button>
              </div>
            </div>
          </div>
        )}

        {albumPhotos.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white px-6 py-16 text-center">
            <p className="text-sm font-medium text-zinc-900">This album has no photos yet</p>
            <p className="mt-1 text-xs text-zinc-500">
              Choose photos from your library or save a scene search directly here.
            </p>
            <button
              type="button"
              onClick={() => {
                setPickerIds(new Set());
                setShowPicker(true);
              }}
              className="mt-4 min-h-[42px] rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white hover:bg-zinc-800 cursor-pointer"
            >
              Add Photos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
            {albumPhotos.map((photo) => (
              <PhotoTile
                key={photo.id}
                photo={photo}
                onOpen={onOpenPhoto}
                onToggleFavorite={onToggleFavorite}
                onLongPress={onLongPressPhoto}
              />
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-6 pb-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
            Albums
          </h1>
          <p className="mt-1 text-sm text-zinc-500 tabular-nums">
            {albums.length} {albums.length === 1 ? "album" : "albums"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {photos.length >= 2 && (
            <button
              type="button"
              disabled={generatingSmart}
              onClick={() => void handleGenerateSmart()}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {generatingSmart ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              ) : isPro ? (
                <Layers className="h-4 w-4 text-blue-600" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-zinc-400" />
              )}
              {generatingSmart ? "Curating..." : "Smart Organize"}
              {!isPro && (
                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                  Pro
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            New Album
          </button>
        </div>
      </div>

      {smartError && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          {smartError}
        </p>
      )}

      {smartSuggestions.length > 0 && (
        <div className="rounded-2xl border border-blue-200/80 bg-blue-50/50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Suggested smart albums
              </h2>
              <p className="text-xs text-zinc-600">
                Grouped from your library&apos;s scenes, lighting, and dates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSmartSuggestions([])}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-800 cursor-pointer"
            >
              Dismiss
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {smartSuggestions.map((sug) => (
              <div
                key={sug.name}
                className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3.5"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    {sug.photoIds.slice(0, 4).map((pid) => {
                      const p = photoMap.get(pid);
                      if (!p) return null;
                      return (
                        <img
                          key={pid}
                          src={p.thumbSrc || p.src}
                          alt={p.title}
                          referrerPolicy="no-referrer"
                          className="h-11 w-11 rounded-lg object-cover bg-zinc-100"
                        />
                      );
                    })}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900">{sug.name}</h3>
                    <p className="mt-0.5 text-xs text-zinc-500 leading-snug">
                      {sug.theme}
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">{sug.photoIds.length} photos</span>
                      <span aria-hidden="true"> · </span>
                      {sug.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onCreateAlbum(sug.name, sug.description, sug.photoIds);
                      setSmartSuggestions((prev) =>
                        prev.filter((item) => item.name !== sug.name)
                      );
                    }}
                    className="min-h-[38px] flex-1 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                  >
                    Create Album
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSmartSuggestions((prev) =>
                        prev.filter((item) => item.name !== sug.name)
                      )
                    }
                    className="min-h-[38px] rounded-lg px-3 text-xs font-medium text-zinc-500 hover:bg-zinc-100 cursor-pointer"
                  >
                    Skip
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="album-name" className="block text-xs font-medium text-zinc-700 mb-1">
                Album name
              </label>
              <input
                id="album-name"
                type="text"
                autoFocus
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Summer Trip, Favorites, Recipes..."
                className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="album-desc" className="block text-xs font-medium text-zinc-700 mb-1">
                Description (optional)
              </label>
              <input
                id="album-desc"
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="A short note about this collection"
                className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="min-h-[40px] rounded-xl px-4 text-xs font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
            >
              Create Album
            </button>
          </div>
        </form>
      )}

      {albums.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white px-6 py-16 text-center">
          <FolderOpen className="mx-auto mb-3 h-7 w-7 text-zinc-400" />
          <p className="text-sm font-medium text-zinc-900">No albums yet</p>
          <p className="mt-1 text-xs text-zinc-500">
            Create an album to curate photos manually, or save any scene search.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {albums.map((album) => {
            const list = photosByAlbum.get(album.id) ?? [];
            return (
              <AlbumCard
                key={album.id}
                album={album}
                list={list}
                brokenThumbs={brokenThumbs}
                onMarkBroken={(id) => setBrokenThumbs((prev) => new Set(prev).add(id))}
                onOpen={(a) => setActiveAlbumId(a.id)}
                onLongPress={(a) => setMenuAlbumId(a.id)}
              />
            );
          })}
        </div>
      )}

      {(() => {
        const menuAlbum = menuAlbumId ? albums.find((a) => a.id === menuAlbumId) ?? null : null;
        const menuList = menuAlbum ? photosByAlbum.get(menuAlbum.id) ?? [] : [];
        const menuCover = menuList[0];
        return (
          <AlbumActionSheet
            album={menuAlbum}
            photoCount={menuList.length}
            coverSrc={menuCover ? menuCover.thumbSrc || menuCover.src : undefined}
            onClose={() => setMenuAlbumId(null)}
            onOpen={(a) => setActiveAlbumId(a.id)}
            onManagePhotos={(a) => {
              const current = photosByAlbum.get(a.id) ?? [];
              setPickerIds(new Set(current.map((p) => p.id)));
              setActiveAlbumId(a.id);
              setShowPicker(true);
            }}
            onRename={onRenameAlbum}
            onDelete={(id) => {
              onDeleteAlbum(id);
              if (activeAlbumId === id) setActiveAlbumId(null);
            }}
          />
        );
      })()}
    </section>
  );
}
