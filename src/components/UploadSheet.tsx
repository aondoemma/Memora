import { useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { usePlan } from "../contexts/PlanContext";
import { analyzePhotoScene } from "../lib/api";
import { cleanTitleFromFilename, processUploadedFile } from "../lib/imageUtils";
import { canUseAiTag, PLAN_LIMITS } from "../lib/plan";
import { saveVideoBlob } from "../lib/storage";
import { extractVideoMetadataAndPoster, formatDuration } from "../lib/videoUtils";
import type { PhotoRecord } from "../types";

interface UploadSheetProps {
  open: boolean;
  autoIndex?: boolean;
  onClose: () => void;
  onPhotoAdded: (photo: PhotoRecord) => void;
  onPhotoUpdated?: (photo: PhotoRecord) => void;
}

interface UploadItem {
  id: string;
  name: string;
  preview: string;
  status: "processing" | "indexing" | "done" | "error";
  detail: string;
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|mkv|3gp|m4v|avi)$/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i;

function isVideoFile(file: File): boolean {
  return file.type.startsWith("video/") || VIDEO_EXT_RE.test(file.name);
}

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || (!file.type && IMAGE_EXT_RE.test(file.name));
}

export function UploadSheet({
  open,
  autoIndex = true,
  onClose,
  onPhotoAdded,
  onPhotoUpdated,
}: UploadSheetProps) {
  const { plan, recordAiTag } = usePlan();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<UploadItem[]>([]);
  const [processingCount, setProcessingCount] = useState(0);

  if (!open) return null;

  const updateItem = (id: string, patch: Partial<UploadItem>) => {
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const processOneFile = async (id: string, file: File) => {
    try {
      const today = new Date().toISOString().slice(0, 10);

      if (isVideoFile(file)) {
        if (file.size > 150 * 1024 * 1024) {
          throw new Error("Video exceeds 150 MB local storage limit.");
        }
        const meta = await extractVideoMetadataAndPoster(file);
        const videoId = `video-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        await saveVideoBlob(videoId, file);

        const baseRecord: PhotoRecord = {
          id: videoId,
          title: cleanTitleFromFilename(file.name),
          src: meta.posterDataUrl,
          thumbSrc: meta.posterDataUrl,
          mimeType: meta.mimeType,
          width: meta.width,
          height: meta.height,
          fileSize: file.size,
          sceneCategory: "Everyday",
          sceneDescription: `Video clip (${formatDuration(meta.duration)}) saved locally on this device.`,
          tags: ["video"],
          mood: "calm",
          timeOfDay: "midday",
          setting: "outdoor",
          dominantColor: meta.dominantColor,
          favorite: false,
          albumIds: [],
          dateTaken: file.lastModified
            ? new Date(file.lastModified).toISOString().slice(0, 10)
            : today,
          uploadedAt: Date.now(),
          analyzed: false,
          mediaType: "video",
          duration: meta.duration,
          videoBlobId: videoId,
        };

        onPhotoAdded(baseRecord);

        if (!autoIndex) {
          updateItem(id, {
            preview: meta.posterDataUrl,
            status: "done",
            detail: `Video saved (${formatDuration(meta.duration)})`,
          });
          return;
        }

        if (!canUseAiTag(plan)) {
          updateItem(id, {
            preview: meta.posterDataUrl,
            status: "done",
            detail: `Saved locally (${PLAN_LIMITS.free.aiTagsPerDay}/day AI tag limit reached)`,
          });
          return;
        }
        recordAiTag();

        updateItem(id, {
          preview: meta.posterDataUrl,
          status: "indexing",
          detail: `Video saved (${formatDuration(meta.duration)}) · Tagging scene...`,
        });

        try {
          const base64 = meta.analysisDataUrl.slice(meta.analysisDataUrl.indexOf(",") + 1);
          const analysis = await analyzePhotoScene(base64, "image/jpeg");
          const indexed: PhotoRecord = {
            ...baseRecord,
            title: analysis.title,
            sceneCategory: analysis.sceneCategory,
            sceneDescription: analysis.sceneDescription,
            tags: Array.from(new Set(["video", ...analysis.tags])).slice(0, 14),
            mood: analysis.mood,
            timeOfDay: analysis.timeOfDay,
            setting: analysis.setting,
            dominantColor: analysis.dominantColor || baseRecord.dominantColor,
            analyzed: true,
          };
          onPhotoUpdated?.(indexed);
          updateItem(id, {
            status: "done",
            detail: `Video filed under ${analysis.sceneCategory}`,
          });
        } catch {
          updateItem(id, {
            status: "done",
            detail: `Video saved locally (${formatDuration(meta.duration)})`,
          });
        }
        return;
      }

      const processed = await processUploadedFile(file);

      const baseRecord: PhotoRecord = {
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        title: cleanTitleFromFilename(file.name),
        src: processed.displayDataUrl,
        thumbSrc: processed.thumbDataUrl,
        mimeType: processed.mimeType,
        width: processed.width,
        height: processed.height,
        fileSize: file.size,
        sceneCategory: "Everyday",
        sceneDescription: "",
        tags: [],
        mood: "calm",
        timeOfDay: "midday",
        setting: "outdoor",
        dominantColor: processed.dominantColor,
        favorite: false,
        albumIds: [],
        dateTaken: file.lastModified
          ? new Date(file.lastModified).toISOString().slice(0, 10)
          : today,
        uploadedAt: Date.now(),
        analyzed: false,
        mediaType: "photo",
      };

      // Add immediately so the photo appears in the library without waiting for AI tagging
      onPhotoAdded(baseRecord);

      if (!autoIndex) {
        updateItem(id, {
          preview: processed.thumbDataUrl,
          status: "done",
          detail: "Saved (auto-tag disabled in Settings)",
        });
        return;
      }

      if (!canUseAiTag(plan)) {
        updateItem(id, {
          preview: processed.thumbDataUrl,
          status: "done",
          detail: `Saved locally (${PLAN_LIMITS.free.aiTagsPerDay}/day AI tag limit reached)`,
        });
        return;
      }
      recordAiTag();

      updateItem(id, {
        preview: processed.thumbDataUrl,
        status: "indexing",
        detail: "Added · Tagging scene...",
      });

      const base64 = processed.analysisDataUrl.slice(
        processed.analysisDataUrl.indexOf(",") + 1
      );

      try {
        const analysis = await analyzePhotoScene(base64, "image/jpeg");
        const indexed: PhotoRecord = {
          ...baseRecord,
          title: analysis.title,
          sceneCategory: analysis.sceneCategory,
          sceneDescription: analysis.sceneDescription,
          tags: analysis.tags,
          mood: analysis.mood,
          timeOfDay: analysis.timeOfDay,
          setting: analysis.setting,
          dominantColor: analysis.dominantColor || baseRecord.dominantColor,
          analyzed: true,
        };
        if (onPhotoUpdated) {
          onPhotoUpdated(indexed);
        } else {
          onPhotoAdded(indexed);
        }
        updateItem(id, {
          status: "done",
          detail: `Filed under ${analysis.sceneCategory}`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Scene tagging timed out.";
        const fallback: PhotoRecord = { ...baseRecord, analysisError: msg };
        if (onPhotoUpdated) {
          onPhotoUpdated(fallback);
        }
        updateItem(id, {
          status: "error",
          detail: `Saved to library (${msg})`,
        });
      }
    } catch (err) {
      updateItem(id, {
        status: "error",
        detail: err instanceof Error ? err.message : "Could not process media file.",
      });
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => isImageFile(f) || isVideoFile(f));
    if (files.length === 0) return;

    const items = files.map((file) => ({
      id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
    }));

    setQueue((prev) => [
      ...items.map(({ id, file }) => ({
        id,
        name: file.name,
        preview: "",
        status: "processing" as const,
        detail: isVideoFile(file) ? "Preparing video..." : "Preparing photo...",
      })),
      ...prev,
    ]);

    setProcessingCount((c) => c + items.length);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";

    // Run up to 3 uploads + scene tags in parallel for speed
    const concurrency = 3;
    let cursor = 0;
    const worker = async () => {
      while (cursor < items.length) {
        const idx = cursor;
        cursor += 1;
        const item = items[idx];
        await processOneFile(item.id, item.file);
        setProcessingCount((c) => Math.max(0, c - 1));
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
    );
  };

  const handleClose = () => {
    setQueue([]);
    onClose();
  };

  const busy = processingCount > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px]"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add photos"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white shadow-xl overflow-hidden max-h-[88vh] flex flex-col"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="h-1.5 w-10 rounded-full bg-zinc-300" />
        </div>

        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">Add Photos & Videos</h2>
            <p className="text-xs text-zinc-500">
              Photos sync to cloud; videos save locally for instant playback and editing.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close upload sheet"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`rounded-2xl border border-dashed px-5 py-8 text-center transition-colors ${
              dragging
                ? "border-blue-600 bg-blue-50/70"
                : "border-zinc-300 bg-zinc-50/80"
            }`}
          >
            <Upload className="mx-auto mb-3 h-6 w-6 text-zinc-600" />
            <p className="text-sm font-medium text-zinc-900">
              Drop photos or videos here to add them
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Supports JPG, PNG, WebP, MP4, and WebM.
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="h-4 w-4" />
                Choose Media
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0 sm:hidden"
              >
                <Camera className="h-4 w-4" />
                Take Photo
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,.mp4,.mov,.webm,.mkv,.3gp,.m4v"
              multiple
              onChange={(e) => void handleFiles(e.target.files)}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleFiles(e.target.files)}
              className="hidden"
            />
          </div>

          {queue.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-zinc-600">
                Recent additions{busy ? ` (${processingCount} tagging)` : ""}
              </h3>
              <div className="divide-y divide-zinc-200/80 rounded-xl border border-zinc-200 overflow-hidden bg-white">
                {queue.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-zinc-100">
                      {item.preview ? (
                        <img
                          src={item.preview}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-900">{item.name}</p>
                      <p className="truncate text-xs text-zinc-500">{item.detail}</p>
                    </div>
                    <div className="shrink-0">
                      {item.status === "done" && (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      )}
                      {item.status === "error" && (
                        <AlertCircle className="h-5 w-5 text-amber-600" />
                      )}
                      {(item.status === "processing" || item.status === "indexing") && (
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-zinc-200 px-5 py-3 flex justify-end pb-safe">
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] rounded-xl bg-zinc-900 px-5 text-sm font-medium text-white hover:bg-zinc-800 cursor-pointer"
          >
            {busy ? "Close & Continue" : "Done"}
          </button>
        </div>
      </div>
    </div>
  );
}
