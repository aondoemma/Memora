import { useState } from "react";
import { Check, Heart, Image as ImageIcon, Play } from "lucide-react";
import { formatDuration } from "../lib/videoUtils";
import type { PhotoRecord } from "../types";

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
}: PhotoTileProps) {
  const [imgError, setImgError] = useState(false);

  const isTallScreenshot =
    photo.mediaType !== "video" &&
    ((photo.width > 0 && photo.height > 0 && photo.height / photo.width >= 1.5) ||
      /\bscreenshot\b/i.test(photo.title));

  const handleClick = () => {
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
        aria-label={selectMode ? `Select ${photo.title}` : `Open ${photo.title}`}
        className={`relative w-full overflow-hidden rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100 transition-transform duration-150 ease-out active:scale-[0.985] ${aspectClass} ${
          isTallScreenshot
            ? "bg-[#F1F2F4] dark:bg-[#171B24] border border-zinc-200/80 dark:border-[#272B38]"
            : "bg-zinc-200"
        } ${
          selected ? "ring-2 ring-blue-600 ring-offset-2 ring-offset-[#F7F7F8] dark:ring-offset-[#0B0D12]" : ""
        }`}
      >
        {!imgError ? (
          isTallScreenshot ? (
            <div
              className={`flex h-full w-full items-center justify-center ${
                compact ? "p-1.5" : "px-2.5 pt-2.5 pb-11 sm:pb-2.5 sm:group-hover:pb-11 transition-all duration-150"
              }`}
            >
              <img
                src={photo.thumbSrc || photo.src}
                alt={photo.sceneDescription || photo.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className={`max-h-full max-w-full rounded-[4px] object-contain shadow-sm ring-1 ring-black/10 dark:ring-white/10 transition-transform duration-200 ease-out ${
                  selected ? "scale-[0.94]" : "group-hover:scale-[1.03]"
                }`}
              />
            </div>
          ) : (
            <img
              src={photo.thumbSrc || photo.src}
              alt={photo.sceneDescription || photo.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className={`h-full w-full object-cover transition-transform duration-200 ease-out ${
                selected ? "scale-[0.94]" : "group-hover:scale-[1.03]"
              }`}
            />
          )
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

        {photo.mediaType === "video" && (
          <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-xs tabular-nums">
            <Play className="h-2.5 w-2.5 fill-white" />
            {formatDuration(photo.duration)}
          </div>
        )}

        {!compact && (
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 px-3 pb-2.5 transition-opacity duration-150 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 ${
              isTallScreenshot
                ? "bg-white/95 dark:bg-[#14171F]/95 border-t border-zinc-200/70 dark:border-[#272B38] pt-2"
                : "bg-gradient-to-t from-black/75 via-black/30 to-transparent pt-8"
            }`}
          >
            <p
              className={`truncate text-[13px] font-medium leading-snug ${
                isTallScreenshot ? "text-zinc-900" : "text-white"
              }`}
            >
              {photo.title}
            </p>
            <p
              className={`truncate text-[11px] leading-snug ${
                isTallScreenshot ? "text-zinc-500" : "text-white/80"
              }`}
            >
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
