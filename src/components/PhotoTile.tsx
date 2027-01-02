import { useState } from "react";
import { Camera, Check, Heart, Image as ImageIcon, Play, Smartphone } from "lucide-react";
import { useLongPress } from "../hooks/useLongPress";
import { formatDuration } from "../lib/videoUtils";
import type { PhotoRecord } from "../types";

export function isScreenshotPhoto(photo: PhotoRecord): boolean {
  if (photo.mediaType === "video") return false;
  const text = `${photo.title} ${photo.sceneDescription} ${photo.tags.join(" ")}`.toLowerCase();
  if (/\b(screenshot|screen\s?shot|screen\s?capture|screencap)\b/.test(text)) {
    return true;
  }
  if (
    photo.tags.some((t) => {
      const lower = t.toLowerCase();
      return lower === "screenshot" || lower === "screenshots";
    })
  ) {
    return true;
  }
  // Tall phone aspect ratios (e.g. 19.5:9 / 20:9) are almost always screenshots.
  if (photo.width > 0 && photo.height > 0 && photo.height / photo.width >= 1.85) {
    return true;
  }
  return false;
}

interface PhotoTileProps {
  photo: PhotoRecord;
  aspectClass?: string;
  compact?: boolean;
  selectMode?: boolean;
  selected?: boolean;
  matchReason?: string;
  onOpen: (photo: PhotoRecord) => void;
  onToggleSelect?: (id: string) => void;
  onToggleFavorite?: (id: string) => void;
  onLongPress?: (photo: PhotoRecord) => void;
}

export function PhotoTile({
  photo,
  aspectClass = "aspect-[4/3]",
  compact = false,
  selectMode = false,
  selected = false,
  matchReason,
  onOpen,
  onToggleSelect,
  onToggleFavorite,
  onLongPress,
}: PhotoTileProps) {
  const [imgError, setImgError] = useState(false);

  const isScreenshot = isScreenshotPhoto(photo);

  const { handlers: longPressHandlers, consumeLongPressClick } = useLongPress({
    onLongPress: () => {
      if (onLongPress && !selectMode) {
        onLongPress(photo);
      }
    },
  });

  const handleClick = () => {
    if (consumeLongPressClick()) return;
    if (selectMode && onToggleSelect) {
      onToggleSelect(photo.id);
      return;
    }
    onOpen(photo);
  };

  return (
    <div className="group flex flex-col">
      <div
        role="button"
        tabIndex={0}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleClick();
          }
        }}
        {...(onLongPress && !selectMode ? longPressHandlers : {})}
        aria-label={selectMode ? `Select ${photo.title}` : `Open ${photo.title}`}
        className={`relative w-full overflow-hidden rounded-xl bg-zinc-200 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100 transition-transform duration-150 ease-out active:scale-[0.985] ${aspectClass} ${
          selected ? "ring-2 ring-blue-600 ring-offset-2 ring-offset-[#F7F7F8] dark:ring-offset-[#0B0D12]" : ""
        }`}
      >
        {!imgError ? (
          <img
            src={photo.thumbSrc || photo.src}
            alt={photo.sceneDescription || photo.title}
            loading="lazy"
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={`h-full w-full object-cover ${
              isScreenshot ? "object-top" : "object-center"
            } transition-transform duration-200 ease-out ${
              selected ? "scale-[0.94]" : "group-hover:scale-[1.03]"
            }`}
          />
        ) : (
          <div
            className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-white"
            style={{ backgroundColor: photo.dominantColor || "#475569" }}
          >
            <ImageIcon className="h-6 w-6 opacity-80" />
            <span className="text-xs font-medium leading-tight line-clamp-2 opacity-95">
              {photo.title}
            </span>
          </div>
        )}

        {photo.mediaType === "video" ? (
          <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-xs tabular-nums">
            <Play className="h-2.5 w-2.5 fill-white" />
            {formatDuration(photo.duration)}
          </div>
        ) : !compact ? (
          <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-xs">
            {isScreenshot ? (
              <>
                <Smartphone className="h-2.5 w-2.5" />
                Screenshot
              </>
            ) : (
              <>
                <Camera className="h-2.5 w-2.5" />
                Photo
              </>
            )}
          </div>
        ) : isScreenshot ? (
          <div
            aria-label="Screenshot"
            className="pointer-events-none absolute left-1.5 top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs"
          >
            <Smartphone className="h-2.5 w-2.5" />
          </div>
        ) : null}

        {!compact && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-3 pb-2.5 pt-8 transition-opacity duration-150 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
            <p className="truncate text-[13px] font-medium leading-snug text-white">
              {photo.title}
            </p>
            <p className="truncate text-[11px] leading-snug text-white/80">
              {photo.sceneCategory}
              <span aria-hidden="true"> · </span>
              {photo.timeOfDay}
            </p>
          </div>
        )}

        {selectMode && (
          <div
            className={`absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full border transition-colors duration-150 ${
              selected
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-white/90 bg-black/35 text-transparent"
            }`}
          >
            <Check className="h-3.5 w-3.5 stroke-[2.75]" />
          </div>
        )}

        {!selectMode && onToggleFavorite && !compact && (
          <button
            type="button"
            aria-label={photo.favorite ? `Remove ${photo.title} from favorites` : `Favorite ${photo.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(photo.id);
            }}
            className={`absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center rounded-full transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-white ${
              photo.favorite
                ? "opacity-100 bg-black/40 text-white"
                : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 bg-black/35 text-white/90 hover:text-white"
            }`}
          >
            <Heart
              className={`h-4 w-4 ${photo.favorite ? "fill-white text-white" : ""}`}
            />
          </button>
        )}

        {!selectMode && compact && photo.favorite && (
          <div className="pointer-events-none absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-black/45 text-white">
            <Heart className="h-3 w-3 fill-white" />
          </div>
        )}
      </div>

      {matchReason && (
        <div className="mt-1.5 px-0.5">
          <p className="truncate text-[13px] font-medium text-zinc-900">{photo.title}</p>
          <p className="truncate text-xs text-zinc-500">{matchReason}</p>
        </div>
      )}
    </div>
  );
}
