import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { formatFileSize, formatPhotoDate } from "../lib/imageUtils";
import { sharePhotosNative } from "../lib/shareUtils";
import { getVideoBlob } from "../lib/storage";
import { buildVideoCssFilter, formatDuration } from "../lib/videoUtils";
import {
  ALL_SCENE_CATEGORIES,
  type AlbumRecord,
  type PhotoRecord,
  type SceneCategory,
} from "../types";
import { ImageEditorModal } from "./ImageEditorModal";
import { VideoEditorModal } from "./VideoEditorModal";

interface LightboxModalProps {
  photo: PhotoRecord | null;
  allPhotos: PhotoRecord[];
  albums: AlbumRecord[];
  onClose: () => void;
  onSelectPhoto: (photo: PhotoRecord) => void;
  onToggleFavorite: (id: string) => void;
  onUpdatePhoto: (photo: PhotoRecord) => void;
  onDeletePhoto: (id: string) => void;
  onReanalyzePhoto: (photo: PhotoRecord) => Promise<void>;
  onAddPhotoCopy?: (copy: PhotoRecord) => void;
  onShowToast?: (message: string) => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function LightboxModal({
  photo,
  allPhotos,
  albums,
  onClose,
  onSelectPhoto,
  onToggleFavorite,
  onUpdatePhoto,
  onDeletePhoto,
  onReanalyzePhoto,
  onAddPhotoCopy,
  onShowToast,
}: LightboxModalProps) {
  const [showInfo, setShowInfo] = useState(true);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [reanalyzeError, setReanalyzeError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const videoElRef = useRef<HTMLVideoElement>(null);

  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const didMoveRef = useRef(false);
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const lastTapRef = useRef<number>(0);
  const tapTimerRef = useRef<number | null>(null);

  const [draftTitle, setDraftTitle] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftTags, setDraftTags] = useState("");
  const [draftCategory, setDraftCategory] = useState<SceneCategory>("Everyday");

  useEffect(() => {
    if (!photo) return;
    setDraftTitle(photo.title);
    setDraftDesc(photo.sceneDescription);
    setDraftTags(photo.tags.join(", "));
    setDraftCategory(photo.sceneCategory);
    setConfirmDelete(false);
    setReanalyzeError(null);
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setEditorOpen(false);
  }, [photo?.id]);

  useEffect(() => {
    let url = "";
    let mounted = true;
    setVideoUrl(null);
    if (!photo || photo.mediaType !== "video") return;
    if (photo.nativeVideoUrl) {
      setVideoUrl(photo.nativeVideoUrl);
      return;
    }
    if (!photo.videoBlobId) return;
    getVideoBlob(photo.videoBlobId).then((blob) => {
      if (!mounted || !blob) return;
      url = URL.createObjectURL(blob);
      setVideoUrl(url);
    });
    return () => {
      mounted = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo?.id, photo?.mediaType, photo?.videoBlobId, photo?.nativeVideoUrl]);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    };
  }, []);

  const currentIdx = photo ? allPhotos.findIndex((p) => p.id === photo.id) : -1;
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx >= 0 && currentIdx < allPhotos.length - 1;

  const clampOffset = (nextScale: number, x: number, y: number) => {
    if (nextScale <= 1) return { x: 0, y: 0 };
    const rect = stageRef.current?.getBoundingClientRect();
    const maxX = rect ? ((nextScale - 1) * rect.width) / 2 : 300;
    const maxY = rect ? ((nextScale - 1) * rect.height) / 2 : 300;
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  };

  const applyScale = (targetScale: number, anchorX = 0, anchorY = 0) => {
    const next = clamp(Number(targetScale.toFixed(2)), MIN_SCALE, MAX_SCALE);
    if (next <= 1) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
      return;
    }
    const ratio = next / scale;
    const nextX = offset.x * ratio + anchorX * (1 - ratio);
    const nextY = offset.y * ratio + anchorY * (1 - ratio);
    setScale(next);
    setOffset(clampOffset(next, nextX, nextY));
  };

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    if (!photo) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        if (e.key === "Escape") target.blur();
        return;
      }
      if (e.key === "Escape") {
        if (scale > 1) {
          resetZoom();
        } else if (chromeHidden) {
          setChromeHidden(false);
        } else {
          onClose();
        }
      }
      if (e.key === "+" || e.key === "=") applyScale(scale + 0.5);
      if (e.key === "-") applyScale(scale - 0.5);
      if (e.key === "0") resetZoom();
      if (e.key === "f" || e.key === "F") {
        setChromeHidden((v) => !v);
      }
      if (e.key === "ArrowLeft" && hasPrev && scale === 1) {
        onSelectPhoto(allPhotos[currentIdx - 1]);
      }
      if (e.key === "ArrowRight" && hasNext && scale === 1) {
        onSelectPhoto(allPhotos[currentIdx + 1]);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, currentIdx, hasPrev, hasNext, allPhotos, onClose, onSelectPhoto, scale, offset, chromeHidden]);

  if (!photo) return null;

  const commitEdits = () => {
    const cleanTags = draftTags
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length > 0);
    onUpdatePhoto({
      ...photo,
      title: draftTitle.trim() || photo.title,
      sceneDescription: draftDesc.trim(),
      tags: Array.from(new Set(cleanTags)).slice(0, 14),
      sceneCategory: draftCategory,
    });
  };

  const toggleAlbumMembership = (albumId: string) => {
    const exists = photo.albumIds.includes(albumId);
    const nextIds = exists
      ? photo.albumIds.filter((id) => id !== albumId)
      : [...photo.albumIds, albumId];
    onUpdatePhoto({ ...photo, albumIds: nextIds });
  };

  const handleReanalyze = async () => {
    setReanalyzing(true);
    setReanalyzeError(null);
    try {
      await onReanalyzePhoto(photo);
    } catch (err) {
      setReanalyzeError(
        err instanceof Error ? err.message : "Could not re-analyze photo."
      );
    } finally {
      setReanalyzing(false);
    }
  };

  const handleDownload = async () => {
    if (photo.mediaType === "video") {
      if (photo.nativeVideoUrl) {
        const ext = photo.mimeType.includes("webm") ? "webm" : "mp4";
        const link = document.createElement("a");
        link.href = photo.nativeVideoUrl;
        link.download = `${photo.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "video"}.${ext}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        return;
      }
      if (photo.videoBlobId) {
        const blob = await getVideoBlob(photo.videoBlobId);
        if (!blob) {
          onShowToast?.("Video file is not available on this device.");
          return;
        }
        const ext = blob.type.includes("webm") ? "webm" : "mp4";
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${photo.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "video"}.${ext}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
        return;
      }
    }
    const link = document.createElement("a");
    link.href = photo.src;
    link.download = `${
      photo.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "photo"
    }.jpg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleShare = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const result = await sharePhotosNative([photo]);
      if (result.message && onShowToast) {
        onShowToast(result.message);
      }
    } finally {
      setSharing(false);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    const rect = stageRef.current?.getBoundingClientRect();
    const anchorX = rect ? e.clientX - (rect.left + rect.width / 2) : 0;
    const anchorY = rect ? e.clientY - (rect.top + rect.height / 2) : 0;
    applyScale(scale + delta, anchorX, anchorY);
  };

  const handleImageTap = (clientX: number, clientY: number) => {
    const now = Date.now();
    const elapsed = now - lastTapRef.current;
    lastTapRef.current = now;

    if (elapsed > 0 && elapsed < 260) {
      // Double-tap / double-click: toggle zoom to 2.5x at tap point
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      if (scale > 1) {
        resetZoom();
      } else {
        const rect = stageRef.current?.getBoundingClientRect();
        const anchorX = rect ? clientX - (rect.left + rect.width / 2) : 0;
        const anchorY = rect ? clientY - (rect.top + rect.height / 2) : 0;
        setChromeHidden(true);
        applyScale(2.5, anchorX, anchorY);
      }
      return;
    }

    // Single tap: toggle clean true fullscreen mode
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = window.setTimeout(() => {
      setChromeHidden((prev) => !prev);
      tapTimerRef.current = null;
    }, 220);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return; // touch handled below for pinch
    didMoveRef.current = false;
    if (scale > 1) {
      setIsDragging(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        origX: offset.x,
        origY: offset.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    if (!panStartRef.current || scale <= 1) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    if (Math.hypot(dx, dy) > 4) didMoveRef.current = true;
    setOffset(clampOffset(scale, panStartRef.current.origX + dx, panStartRef.current.origY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    setIsDragging(false);
    panStartRef.current = null;
    if (!didMoveRef.current) {
      handleImageTap(e.clientX, e.clientY);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    didMoveRef.current = false;
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchStartRef.current = { dist, scale };
      panStartRef.current = null;
      setChromeHidden(true);
    } else if (e.touches.length === 1 && scale > 1) {
      setIsDragging(true);
      panStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        origX: offset.x,
        origY: offset.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      didMoveRef.current = true;
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const next = clamp(
        (dist / Math.max(pinchStartRef.current.dist, 1)) * pinchStartRef.current.scale,
        MIN_SCALE,
        MAX_SCALE
      );
      setScale(next);
      setOffset((prev) => clampOffset(next, prev.x, prev.y));
    } else if (e.touches.length === 1 && panStartRef.current && scale > 1) {
      const dx = e.touches[0].clientX - panStartRef.current.x;
      const dy = e.touches[0].clientY - panStartRef.current.y;
      if (Math.hypot(dx, dy) > 4) didMoveRef.current = true;
      setOffset(
        clampOffset(scale, panStartRef.current.origX + dx, panStartRef.current.origY + dy)
      );
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) pinchStartRef.current = null;
    if (e.touches.length === 0) {
      setIsDragging(false);
      panStartRef.current = null;
      if (!didMoveRef.current && e.changedTouches[0]) {
        handleImageTap(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }
    }
  };

  const detailsVisible = showInfo && !chromeHidden;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={photo.title}
      className="fixed inset-0 z-50 flex flex-col lg:flex-row bg-[#050507] text-white"
    >
      <div className="relative flex flex-1 flex-col min-h-0">
        {!chromeHidden && (
          <div className="absolute top-0 inset-x-0 flex items-center justify-between px-3 sm:px-5 h-14 bg-gradient-to-b from-black/75 to-transparent z-20">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close photo viewer"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-white/95 hover:bg-white/15 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onToggleFavorite(photo.id)}
                aria-label={photo.favorite ? "Unfavorite photo" : "Favorite photo"}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-white/95 hover:bg-white/15 cursor-pointer"
              >
                <Heart className={`h-5 w-5 ${photo.favorite ? "fill-white text-white" : ""}`} />
              </button>
              <button
                type="button"
                onClick={() => setEditorOpen(true)}
                aria-label={photo.mediaType === "video" ? "Edit video" : "Edit photo"}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-white/95 hover:bg-white/15 cursor-pointer"
              >
                <SlidersHorizontal className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={handleShare}
                disabled={sharing}
                aria-label="Share photo"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-white/95 hover:bg-white/15 disabled:opacity-50 cursor-pointer"
              >
                {sharing ? (
                  <Loader2 className="h-4.5 w-4.5 animate-spin" />
                ) : (
                  <Share2 className="h-5 w-5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleDownload()}
                aria-label="Download media"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-white/95 hover:bg-white/15 cursor-pointer"
              >
                <Download className="h-5 w-5" />
              </button>
              {photo.mediaType !== "video" && (
                <button
                  type="button"
                  onClick={() => setChromeHidden(true)}
                  aria-label="View full screen"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-white/95 hover:bg-white/15 cursor-pointer"
                >
                  <Maximize2 className="h-4.5 w-4.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowInfo((v) => !v)}
                aria-label={showInfo ? "Hide photo details" : "Show photo details"}
                className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                  showInfo ? "bg-white/20 text-white" : "text-white/95 hover:bg-white/15"
                }`}
              >
                <Info className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        {chromeHidden && (
          <button
            type="button"
            onClick={() => setChromeHidden(false)}
            aria-label="Exit full screen view"
            className="absolute top-3 right-3 z-20 min-h-[44px] inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3.5 text-xs font-medium text-white hover:bg-black/75 cursor-pointer"
          >
            <Minimize2 className="h-4 w-4" />
            {scale > 1 ? `${Math.round(scale * 100)}%` : "Exit"}
          </button>
        )}

        <div
          ref={stageRef}
          onWheel={photo.mediaType === "video" ? undefined : handleWheel}
          onPointerDown={photo.mediaType === "video" ? undefined : handlePointerDown}
          onPointerMove={photo.mediaType === "video" ? undefined : handlePointerMove}
          onPointerUp={photo.mediaType === "video" ? undefined : handlePointerUp}
          onTouchStart={photo.mediaType === "video" ? undefined : handleTouchStart}
          onTouchMove={photo.mediaType === "video" ? undefined : handleTouchMove}
          onTouchEnd={photo.mediaType === "video" ? undefined : handleTouchEnd}
          className={`relative flex flex-1 items-center justify-center overflow-hidden min-h-0 select-none ${
            photo.mediaType === "video"
              ? "px-3 pt-16 pb-6"
              : `${scale > 1 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"} touch-none ${chromeHidden ? "p-0" : "px-3 pt-14 pb-16"}`
          }`}
        >
          {!chromeHidden && hasPrev && scale === 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPhoto(allPhotos[currentIdx - 1]);
              }}
              aria-label="Previous photo"
              className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-10 h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/25 cursor-pointer"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}

          {photo.mediaType === "video" ? (
            videoUrl ? (
              <div className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-xl bg-black">
                <video
                  ref={videoElRef}
                  src={videoUrl}
                  controls
                  playsInline
                  muted={photo.videoEdits?.muted ?? false}
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    if (photo.videoEdits?.playbackRate) {
                      v.playbackRate = photo.videoEdits.playbackRate;
                    }
                    if (photo.videoEdits?.trimStart) {
                      v.currentTime = photo.videoEdits.trimStart;
                    }
                  }}
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    const end = photo.videoEdits?.trimEnd;
                    if (end && end > 0 && v.currentTime >= end) {
                      v.currentTime = photo.videoEdits?.trimStart || 0;
                    }
                  }}
                  style={{
                    filter: buildVideoCssFilter(photo.videoEdits),
                    transform: photo.videoEdits
                      ? `rotate(${photo.videoEdits.rotation}deg)${photo.videoEdits.flipH ? " scaleX(-1)" : ""}`
                      : undefined,
                  }}
                  className="max-h-[75vh] max-w-full object-contain"
                />
                {photo.videoEdits?.captionText?.trim() && (
                  <div
                    style={{
                      color: photo.videoEdits.captionColor || "#FFFFFF",
                      fontSize: `${Math.max(14, Math.round((photo.videoEdits.captionSize || 28) * 0.72))}px`,
                    }}
                    className={`pointer-events-none absolute inset-x-4 text-center font-bold drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                      photo.videoEdits.captionPosition === "top"
                        ? "top-4"
                        : photo.videoEdits.captionPosition === "center"
                          ? "top-1/2 -translate-y-1/2"
                          : "bottom-14"
                    }`}
                  >
                    {photo.videoEdits.captionText}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 text-white/70">
                <Loader2 className="h-6 w-6 animate-spin" />
                <span className="text-xs">Loading video ({formatDuration(photo.duration)})...</span>
              </div>
            )
          ) : (
            <img
              src={photo.src}
              alt={photo.sceneDescription || photo.title}
              draggable={false}
              referrerPolicy="no-referrer"
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                transition: isDragging ? "none" : "transform 160ms cubic-bezier(0.16, 1, 0.3, 1)",
              }}
              className="max-h-full max-w-full object-contain will-change-transform"
            />
          )}

          {!chromeHidden && hasNext && scale === 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPhoto(allPhotos[currentIdx + 1]);
              }}
              aria-label="Next photo"
              className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-10 h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/25 cursor-pointer"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}
        </div>

        {/* Zoom & fullscreen toolbar */}
        {!chromeHidden && photo.mediaType !== "video" && (
          <div className="pointer-events-none absolute bottom-3 inset-x-0 z-20 flex justify-center px-3">
            <div className="pointer-events-auto inline-flex items-center gap-1 rounded-full bg-black/65 border border-white/15 px-2 py-1 text-white">
              <button
                type="button"
                disabled={scale <= MIN_SCALE}
                onClick={() => applyScale(scale - 0.5)}
                aria-label="Zoom out"
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-full hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                className="min-h-[38px] px-2 text-xs font-medium tabular-nums text-white/90 hover:text-white cursor-pointer"
                title="Reset zoom"
              >
                {Math.round(scale * 100)}%
              </button>
              <button
                type="button"
                disabled={scale >= MAX_SCALE}
                onClick={() => applyScale(scale + 0.5)}
                aria-label="Zoom in"
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-full hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              {scale > 1 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  aria-label="Reset zoom"
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <span className="hidden sm:inline pl-1.5 pr-2 text-[11px] text-white/65 border-l border-white/15 ml-1">
                Tap photo for fullscreen · Double-tap to zoom
              </span>
            </div>
          </div>
        )}
      </div>

      {detailsVisible && (
        <aside className="w-full lg:w-[360px] shrink-0 max-h-[44vh] lg:max-h-none overflow-y-auto bg-white text-zinc-900 border-t lg:border-t-0 lg:border-l border-zinc-200 p-5 space-y-5 pb-safe">
          <div className="space-y-2">
            <label htmlFor="detail-title" className="sr-only">
              Photo title
            </label>
            <input
              id="detail-title"
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitEdits}
              className="w-full rounded-lg border border-transparent hover:border-zinc-200 focus:border-blue-600 focus:bg-white px-2 py-1 -mx-2 text-lg font-semibold tracking-tight text-zinc-900 focus:outline-none"
            />
            <p className="text-xs text-zinc-500 tabular-nums">
              {formatPhotoDate(photo.dateTaken)}
              <span aria-hidden="true"> · </span>
              {photo.timeOfDay}
              <span aria-hidden="true"> · </span>
              {photo.setting}
              <span aria-hidden="true"> · </span>
              {formatFileSize(photo.fileSize)}
            </p>
          </div>

          <div className="space-y-1.5 border-t border-zinc-200 pt-4">
            <div className="flex items-center justify-between">
              <label htmlFor="detail-category" className="text-xs font-semibold text-zinc-700">
                Scene group
              </label>
              <button
                type="button"
                disabled={reanalyzing}
                onClick={() => void handleReanalyze()}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50 cursor-pointer"
              >
                {reanalyzing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Re-analyze Scene
              </button>
            </div>
            <select
              id="detail-category"
              value={draftCategory}
              onChange={(e) => {
                const nextCat = e.target.value as SceneCategory;
                setDraftCategory(nextCat);
                onUpdatePhoto({ ...photo, sceneCategory: nextCat });
              }}
              className="min-h-[42px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            >
              {ALL_SCENE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {reanalyzeError && (
              <p className="text-xs text-red-600">{reanalyzeError}</p>
            )}
            {photo.analysisError && !photo.analyzed && (
              <p className="text-xs text-amber-700">
                Not yet indexed: {photo.analysisError}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="detail-desc" className="text-xs font-semibold text-zinc-700">
              Scene description
            </label>
            <textarea
              id="detail-desc"
              rows={3}
              value={draftDesc}
              onChange={(e) => setDraftDesc(e.target.value)}
              onBlur={commitEdits}
              placeholder="Describe what appears in this photo to make it easier to search..."
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-800 leading-relaxed focus:border-blue-600 focus:bg-white focus:outline-none resize-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="detail-tags" className="text-xs font-semibold text-zinc-700">
              Searchable keywords
            </label>
            <input
              id="detail-tags"
              type="text"
              value={draftTags}
              onChange={(e) => setDraftTags(e.target.value)}
              onBlur={commitEdits}
              placeholder="sunset, beach, warm light..."
              className="min-h-[42px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-800 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            <p className="text-[11px] text-zinc-500">Separate keywords with commas.</p>
          </div>

          {albums.length > 0 && (
            <div className="space-y-2 border-t border-zinc-200 pt-4">
              <p className="text-xs font-semibold text-zinc-700">Albums</p>
              <div className="flex flex-wrap gap-2">
                {albums.map((album) => {
                  const inAlbum = photo.albumIds.includes(album.id);
                  return (
                    <button
                      key={album.id}
                      type="button"
                      onClick={() => toggleAlbumMembership(album.id)}
                      className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                        inAlbum
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                      }`}
                    >
                      {album.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="border-t border-zinc-200 pt-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className="h-3.5 w-3.5 rounded-full border border-black/10"
                style={{ backgroundColor: photo.dominantColor }}
              />
              <span className="text-xs text-zinc-500 capitalize">
                {photo.mood} mood
              </span>
            </div>

            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onDeletePhoto(photo.id);
                  setConfirmDelete(false);
                }}
                className="min-h-[38px] rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                Confirm Delete
              </button>
            )}
          </div>
        </aside>
      )}
      {editorOpen &&
        (photo.mediaType === "video" ? (
          <VideoEditorModal
            photo={photo}
            onClose={() => setEditorOpen(false)}
            onSave={(updated) => onUpdatePhoto(updated)}
            onShowToast={onShowToast}
          />
        ) : (
          <ImageEditorModal
            photo={photo}
            onClose={() => setEditorOpen(false)}
            onSaveReplace={(updated) => {
              onUpdatePhoto(updated);
              onShowToast?.("Photo edits saved");
            }}
            onSaveCopy={(copy) => {
              if (onAddPhotoCopy) {
                onAddPhotoCopy(copy);
                onSelectPhoto(copy);
              } else {
                onUpdatePhoto(copy);
              }
              onShowToast?.("Saved edited copy to Memora");
            }}
          />
        ))}
    </div>
  );
}
