import { useEffect, useState } from "react";
import {
  Check,
  CheckSquare,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  Heart,
  Image as ImageIcon,
  Pencil,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import type { AlbumRecord, PhotoRecord } from "../types";
import { sharePhotosNative } from "../lib/shareUtils";
import { isScreenshotPhoto } from "./PhotoTile";

interface ActionSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  thumbnailSrc?: string;
  children: React.ReactNode;
}

export function ActionSheet({
  open,
  onClose,
  title,
  subtitle,
  thumbnailSrc,
  children,
}: ActionSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-no-swipe="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 mb-1 h-1 w-10 rounded-full bg-zinc-300 sm:hidden" />

        <div className="flex items-center gap-3 px-4 py-3 border-b border-zinc-200/80">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-zinc-100 border border-zinc-200/80 flex items-center justify-center">
            {thumbnailSrc ? (
              <img
                src={thumbnailSrc}
                alt=""
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon className="h-5 w-5 text-zinc-400" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-zinc-900">{title}</p>
            {subtitle && (
              <p className="truncate text-xs text-zinc-500">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close options"
            className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-2">{children}</div>
      </div>
    </div>
  );
}

interface PhotoActionSheetProps {
  photo: PhotoRecord | null;
  albums: AlbumRecord[];
  onClose: () => void;
  onOpen: (photo: PhotoRecord) => void;
  onToggleFavorite: (id: string) => void;
  onDelete?: (id: string) => void;
  onAddToAlbum?: (photoId: string, albumId: string) => void;
  onCreateAlbumAndAdd?: (name: string, photoIds: string[]) => void;
  onReanalyze?: (photo: PhotoRecord) => void;
  onStartSelect?: (photoId: string) => void;
  onShowToast?: (message: string) => void;
}

export function PhotoActionSheet({
  photo,
  albums,
  onClose,
  onOpen,
  onToggleFavorite,
  onDelete,
  onAddToAlbum,
  onCreateAlbumAndAdd,
  onReanalyze,
  onStartSelect,
  onShowToast,
}: PhotoActionSheetProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAlbums, setShowAlbums] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState("");
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setShowAlbums(false);
    setNewAlbumName("");
    setSharing(false);
  }, [photo?.id]);

  if (!photo) return null;

  const mediaLabel =
    photo.mediaType === "video"
      ? "Video"
      : isScreenshotPhoto(photo)
        ? "Screenshot"
        : "Photo";

  const rowClass =
    "flex w-full min-h-[46px] items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-zinc-800 hover:bg-zinc-100 active:bg-zinc-200/70 transition-colors cursor-pointer";

  return (
    <ActionSheet
      open={Boolean(photo)}
      onClose={onClose}
      title={photo.title}
      subtitle={`${mediaLabel} · ${photo.sceneCategory} · ${photo.dateTaken}`}
      thumbnailSrc={photo.thumbSrc || photo.src}
    >
      {showAlbums ? (
        <div className="space-y-2 p-1">
          <div className="flex items-center justify-between px-2">
            <p className="text-xs font-semibold text-zinc-500">Add to album</p>
            <button
              type="button"
              onClick={() => setShowAlbums(false)}
              className="text-xs font-medium text-blue-600 cursor-pointer"
            >
              Back
            </button>
          </div>
          {albums.length > 0 && (
            <div className="max-h-48 overflow-y-auto space-y-1">
              {albums.map((album) => {
                const alreadyIn = photo.albumIds.includes(album.id);
                return (
                  <button
                    key={album.id}
                    type="button"
                    onClick={() => {
                      onAddToAlbum?.(photo.id, album.id);
                      onClose();
                    }}
                    className={rowClass}
                  >
                    <FolderOpen className="h-4 w-4 text-zinc-500 shrink-0" />
                    <span className="flex-1 truncate">{album.name}</span>
                    {alreadyIn && <Check className="h-4 w-4 text-blue-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
          {onCreateAlbumAndAdd && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = newAlbumName.trim();
                if (!trimmed) return;
                onCreateAlbumAndAdd(trimmed, [photo.id]);
                onClose();
              }}
              className="flex items-center gap-2 pt-2 border-t border-zinc-200/80"
            >
              <input
                type="text"
                value={newAlbumName}
                onChange={(e) => setNewAlbumName(e.target.value)}
                placeholder="New album name..."
                className="min-h-[40px] flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newAlbumName.trim()}
                className="min-h-[40px] rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer shrink-0"
              >
                Create
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpen(photo);
            }}
            className={rowClass}
          >
            <ExternalLink className="h-4 w-4 text-zinc-500" />
            Open
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleFavorite(photo.id);
              onClose();
            }}
            className={rowClass}
          >
            <Heart
              className={`h-4 w-4 ${
                photo.favorite ? "fill-red-500 text-red-500" : "text-zinc-500"
              }`}
            />
            {photo.favorite ? "Remove from Favorites" : "Add to Favorites"}
          </button>

          {(onAddToAlbum || onCreateAlbumAndAdd) && (
            <button
              type="button"
              onClick={() => setShowAlbums(true)}
              className={rowClass}
            >
              <FolderPlus className="h-4 w-4 text-zinc-500" />
              Add to Album
            </button>
          )}

          <button
            type="button"
            disabled={sharing}
            onClick={async () => {
              setSharing(true);
              try {
                const res = await sharePhotosNative([photo]);
                if (res.message && onShowToast) onShowToast(res.message);
              } finally {
                setSharing(false);
                onClose();
              }
            }}
            className={rowClass}
          >
            <Share2 className="h-4 w-4 text-zinc-500" />
            {sharing ? "Preparing share..." : "Share"}
          </button>

          {onReanalyze && (
            <button
              type="button"
              onClick={() => {
                onReanalyze(photo);
                onClose();
              }}
              className={rowClass}
            >
              <RefreshCw className="h-4 w-4 text-zinc-500" />
              Re-index Scene
            </button>
          )}

          {onStartSelect && (
            <button
              type="button"
              onClick={() => {
                onStartSelect(photo.id);
                onClose();
              }}
              className={rowClass}
            >
              <CheckSquare className="h-4 w-4 text-zinc-500" />
              Select Multiple
            </button>
          )}

          {onDelete && (
            <div className="mt-1 border-t border-zinc-200/80 pt-1">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex w-full min-h-[46px] items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onDelete(photo.id);
                    onClose();
                  }}
                  className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-red-600 px-3 text-sm font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  Confirm Delete
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </ActionSheet>
  );
}

interface AlbumActionSheetProps {
  album: AlbumRecord | null;
  photoCount: number;
  coverSrc?: string;
  onClose: () => void;
  onOpen: (album: AlbumRecord) => void;
  onManagePhotos: (album: AlbumRecord) => void;
  onRename: (id: string, name: string, description: string) => void;
  onDelete: (id: string) => void;
}

export function AlbumActionSheet({
  album,
  photoCount,
  coverSrc,
  onClose,
  onOpen,
  onManagePhotos,
  onRename,
  onDelete,
}: AlbumActionSheetProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setName(album?.name ?? "");
    setDesc(album?.description ?? "");
  }, [album?.id, album?.name, album?.description]);

  if (!album) return null;

  const rowClass =
    "flex w-full min-h-[46px] items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-zinc-800 hover:bg-zinc-100 active:bg-zinc-200/70 transition-colors cursor-pointer";

  return (
    <ActionSheet
      open={Boolean(album)}
      onClose={onClose}
      title={album.name}
      subtitle={`${photoCount} ${photoCount === 1 ? "photo" : "photos"}`}
      thumbnailSrc={coverSrc}
    >
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = name.trim();
            if (!trimmed) return;
            onRename(album.id, trimmed, desc.trim());
            onClose();
          }}
          className="space-y-3 p-2"
        >
          <input
            type="text"
            autoFocus
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Album name"
            className="min-h-[42px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 focus:border-blue-600 focus:outline-none"
          />
          <input
            type="text"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Description (optional)"
            className="min-h-[42px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 focus:border-blue-600 focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="min-h-[40px] rounded-xl px-3.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpen(album);
            }}
            className={rowClass}
          >
            <FolderOpen className="h-4 w-4 text-zinc-500" />
            Open Album
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onManagePhotos(album);
            }}
            className={rowClass}
          >
            <FolderPlus className="h-4 w-4 text-zinc-500" />
            Manage Photos
          </button>

          <button
            type="button"
            onClick={() => setEditing(true)}
            className={rowClass}
          >
            <Pencil className="h-4 w-4 text-zinc-500" />
            Rename &amp; Edit Details
          </button>

          <div className="mt-1 border-t border-zinc-200/80 pt-1">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex w-full min-h-[46px] items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Delete Album
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onDelete(album.id);
                  onClose();
                }}
                className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-red-600 px-3 text-sm font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Confirm Delete Album
              </button>
            )}
          </div>
        </div>
      )}
    </ActionSheet>
  );
}
