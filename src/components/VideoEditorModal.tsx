import { useEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  FlipHorizontal2,
  Gauge,
  Loader2,
  Lock,
  Pause,
  Play,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Type,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { usePlan } from "../contexts/PlanContext";
import { getVideoBlob } from "../lib/storage";
import {
  buildVideoCssFilter,
  DEFAULT_VIDEO_EDITS,
  exportEditedVideo,
  formatDuration,
} from "../lib/videoUtils";
import type { PhotoRecord, VideoEditSettings } from "../types";

type VideoTab = "trim" | "adjust" | "filter" | "speed" | "text";

const FILTER_OPTIONS: Array<{ id: VideoEditSettings["filter"]; label: string }> = [
  { id: "original", label: "Original" },
  { id: "vivid", label: "Vivid" },
  { id: "warm", label: "Warm" },
  { id: "cool", label: "Cool" },
  { id: "bw", label: "B&W" },
  { id: "vintage", label: "Vintage" },
  { id: "cinema", label: "Cinema" },
];

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const CAPTION_COLORS = ["#FFFFFF", "#000000", "#FDE047", "#EF4444", "#3B82F6", "#10B981"];

interface VideoEditorModalProps {
  photo: PhotoRecord;
  onClose: () => void;
  onSave: (updated: PhotoRecord) => void;
  onShowToast?: (message: string) => void;
}

export function VideoEditorModal({
  photo,
  onClose,
  onSave,
  onShowToast,
}: VideoEditorModalProps) {
  const { isPro, openProModal } = usePlan();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<VideoTab>("trim");
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(photo.duration || 0);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  const [edits, setEdits] = useState<VideoEditSettings>(() => ({
    ...DEFAULT_VIDEO_EDITS,
    ...(photo.videoEdits ?? {}),
    trimEnd: photo.videoEdits?.trimEnd || photo.duration || 0,
  }));

  useEffect(() => {
    let url = "";
    let mounted = true;
    const load = async () => {
      if (photo.nativeVideoUrl) {
        setVideoUrl(photo.nativeVideoUrl);
        setLoading(false);
        return;
      }
      if (!photo.videoBlobId) {
        setError("Video file is missing from this device.");
        setLoading(false);
        return;
      }
      const data = await getVideoBlob(photo.videoBlobId);
      if (!mounted) return;
      if (!data) {
        setError("Could not load video from local storage.");
        setLoading(false);
        return;
      }
      url = URL.createObjectURL(data);
      setBlob(data);
      setVideoUrl(url);
      setLoading(false);
    };
    void load();
    return () => {
      mounted = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo.videoBlobId, photo.nativeVideoUrl]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = edits.playbackRate;
    v.muted = edits.muted;
  }, [edits.playbackRate, edits.muted]);

  const handleLoadedMetadata = () => {
    const v = videoRef.current;
    if (!v) return;
    const dur = Number.isFinite(v.duration) ? v.duration : photo.duration || 0;
    setDuration(dur);
    setEdits((prev) => ({
      ...prev,
      trimEnd: prev.trimEnd > 0 ? Math.min(prev.trimEnd, dur) : dur,
    }));
  };

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    if (edits.trimEnd > 0 && v.currentTime >= edits.trimEnd) {
      v.currentTime = edits.trimStart;
      if (!playing) v.pause();
    }
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (v.currentTime < edits.trimStart || v.currentTime >= edits.trimEnd) {
        v.currentTime = edits.trimStart;
      }
      void v.play();
      setPlaying(true);
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  const handleSave = () => {
    onSave({
      ...photo,
      videoEdits: {
        ...edits,
        trimEnd: edits.trimEnd > edits.trimStart ? edits.trimEnd : duration,
      },
    });
    onShowToast?.("Video edits saved");
    onClose();
  };

  const handleExport = async () => {
    if (!isPro) {
      openProModal("video-export");
      return;
    }
    if (exporting) return;
    let sourceBlob = blob;
    if (!sourceBlob && photo.nativeVideoUrl) {
      try {
        const res = await fetch(photo.nativeVideoUrl);
        if (!res.ok) throw new Error("Could not read video from device.");
        sourceBlob = await res.blob();
        setBlob(sourceBlob);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load video for export.");
        return;
      }
    }
    if (!sourceBlob) return;
    setExporting(true);
    setExportProgress(0);
    setError(null);
    try {
      const exported = await exportEditedVideo(sourceBlob, edits, setExportProgress);
      const url = URL.createObjectURL(exported);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${photo.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "memora-clip"}.webm`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
      onShowToast?.("Exported edited video clip");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Video export failed.");
    } finally {
      setExporting(false);
    }
  };

  const clippedLength = Math.max(0, (edits.trimEnd || duration) - edits.trimStart);

  const transformCss = `rotate(${edits.rotation}deg)${edits.flipH ? " scaleX(-1)" : ""}`;
  const filterCss = buildVideoCssFilter(edits);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit video"
      className="fixed inset-0 z-[60] flex flex-col bg-[#08090D] text-white"
    >
      {/* Top Bar */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-2.5 sm:px-3 pt-[env(safe-area-inset-top,0px)] overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancel video edit"
          className="h-9 w-9 sm:h-10 sm:w-10 shrink-0 inline-flex items-center justify-center rounded-xl text-white/90 hover:bg-white/10 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <span className="min-w-0 flex-1 text-sm font-medium text-white/90 truncate">Edit Video</span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isPro && ((!blob && !photo.nativeVideoUrl) || exporting)}
            onClick={() => void handleExport()}
            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-white/20 px-2.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            {exporting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {exportProgress}%
              </>
            ) : isPro ? (
              <>
                <Download className="h-3.5 w-3.5" />
                Export
              </>
            ) : (
              <>
                <Lock className="h-3 w-3 text-white/70" />
                Export
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
          >
            <Check className="h-3.5 w-3.5" />
            Save
          </button>
        </div>
      </div>

      {/* Preview Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4 min-h-0">
        {loading ? (
          <Loader2 className="h-6 w-6 animate-spin text-white/60" />
        ) : error ? (
          <p className="max-w-sm text-center text-sm text-red-300">{error}</p>
        ) : videoUrl ? (
          <div className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-xl bg-black">
            <video
              ref={videoRef}
              src={videoUrl}
              poster={photo.thumbSrc || photo.src || undefined}
              playsInline
              onLoadedMetadata={handleLoadedMetadata}
              onTimeUpdate={handleTimeUpdate}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onClick={togglePlay}
              style={{ filter: filterCss, transform: transformCss }}
              className="max-h-[58vh] max-w-full object-contain cursor-pointer transition-transform duration-150"
            />
            {edits.captionText.trim() && (
              <div
                style={{
                  color: edits.captionColor,
                  fontSize: `${Math.max(14, Math.round(edits.captionSize * 0.72))}px`,
                }}
                className={`pointer-events-none absolute inset-x-4 text-center font-bold drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                  edits.captionPosition === "top"
                    ? "top-4"
                    : edits.captionPosition === "center"
                      ? "top-1/2 -translate-y-1/2"
                      : "bottom-4"
                }`}
              >
                {edits.captionText}
              </div>
            )}
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? "Pause preview" : "Play preview"}
              className="absolute bottom-3 left-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>
          </div>
        ) : null}
      </div>

      {/* Controls Tray */}
      <div className="shrink-0 border-t border-white/10 bg-[#111319] pb-safe">
        <div className="max-h-[205px] overflow-y-auto px-4 py-3">
          {activeTab === "trim" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-white/70">
                <span>Trim Clip</span>
                <span className="tabular-nums font-medium text-white">
                  {formatDuration(clippedLength)} selected
                </span>
              </div>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-white/75">Start: {formatDuration(edits.trimStart)}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, duration - 0.1)}
                  step={0.1}
                  value={edits.trimStart}
                  onChange={(e) => {
                    const nextStart = Number(e.target.value);
                    const safeStart = Math.min(nextStart, Math.max(0, edits.trimEnd - 0.2));
                    setEdits((prev) => ({ ...prev, trimStart: safeStart }));
                    if (videoRef.current) videoRef.current.currentTime = safeStart;
                  }}
                  className="accent-blue-500 cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-white/75">End: {formatDuration(edits.trimEnd || duration)}</span>
                <input
                  type="range"
                  min={0.2}
                  max={Math.max(0.2, duration)}
                  step={0.1}
                  value={edits.trimEnd || duration}
                  onChange={(e) => {
                    const nextEnd = Number(e.target.value);
                    const safeEnd = Math.max(nextEnd, Math.min(duration, edits.trimStart + 0.2));
                    setEdits((prev) => ({ ...prev, trimEnd: safeEnd }));
                    if (videoRef.current) videoRef.current.currentTime = safeEnd;
                  }}
                  className="accent-blue-500 cursor-pointer"
                />
              </label>
            </div>
          )}

          {activeTab === "adjust" && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEdits((prev) => ({
                      ...prev,
                      rotation: ((prev.rotation + 90) % 360) as VideoEditSettings["rotation"],
                    }))
                  }
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-medium hover:bg-white/15 cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5" /> Rotate ({edits.rotation}°)
                </button>
                <button
                  type="button"
                  onClick={() => setEdits((prev) => ({ ...prev, flipH: !prev.flipH }))}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-medium cursor-pointer ${
                    edits.flipH ? "bg-blue-600 text-white" : "bg-white/10 hover:bg-white/15"
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" /> Flip
                </button>
                <button
                  type="button"
                  onClick={() => setEdits((prev) => ({ ...prev, muted: !prev.muted }))}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-medium cursor-pointer ${
                    edits.muted ? "bg-amber-600 text-white" : "bg-white/10 hover:bg-white/15"
                  }`}
                >
                  {edits.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  {edits.muted ? "Muted" : "Audio On"}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="flex flex-col gap-1 text-[11px] text-white/75">
                  <span>Bright ({edits.brightness}%)</span>
                  <input
                    type="range"
                    min={50}
                    max={150}
                    value={edits.brightness}
                    onChange={(e) => setEdits((p) => ({ ...p, brightness: Number(e.target.value) }))}
                    className="accent-blue-500 cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-white/75">
                  <span>Contrast ({edits.contrast}%)</span>
                  <input
                    type="range"
                    min={50}
                    max={160}
                    value={edits.contrast}
                    onChange={(e) => setEdits((p) => ({ ...p, contrast: Number(e.target.value) }))}
                    className="accent-blue-500 cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-white/75">
                  <span>Color ({edits.saturation}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    value={edits.saturation}
                    onChange={(e) => setEdits((p) => ({ ...p, saturation: Number(e.target.value) }))}
                    className="accent-blue-500 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}

          {activeTab === "filter" && (
            <div className="flex flex-wrap gap-2">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEdits((p) => ({ ...p, filter: opt.id }))}
                  className={`min-h-[40px] rounded-xl px-4 text-xs font-medium cursor-pointer ${
                    edits.filter === opt.id
                      ? "bg-blue-600 text-white"
                      : "bg-white/10 text-white/80 hover:bg-white/15"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {activeTab === "speed" && (
            <div className="space-y-2.5">
              <p className="text-xs text-white/65">Playback Speed</p>
              <div className="flex flex-wrap gap-2">
                {SPEED_OPTIONS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setEdits((p) => ({ ...p, playbackRate: spd }))}
                    className={`min-h-[40px] rounded-xl px-4 text-xs font-medium tabular-nums cursor-pointer ${
                      edits.playbackRate === spd
                        ? "bg-blue-600 text-white"
                        : "bg-white/10 text-white/80 hover:bg-white/15"
                    }`}
                  >
                    {spd}×
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === "text" && (
            <div className="space-y-3">
              <input
                type="text"
                value={edits.captionText}
                onChange={(e) => setEdits((p) => ({ ...p, captionText: e.target.value }))}
                placeholder="Add a caption overlay..."
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white placeholder:text-white/40 focus:border-blue-500 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {(["top", "center", "bottom"] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setEdits((p) => ({ ...p, captionPosition: pos }))}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-medium capitalize cursor-pointer ${
                        edits.captionPosition === pos
                          ? "bg-blue-600 text-white"
                          : "bg-white/10 text-white/75"
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  {CAPTION_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setEdits((p) => ({ ...p, captionColor: hex }))}
                      style={{ backgroundColor: hex }}
                      className={`h-6 w-6 rounded-full border-2 cursor-pointer ${
                        edits.captionColor === hex ? "border-blue-400 scale-110" : "border-white/25"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Tool Tab Strip */}
        <div className="grid grid-cols-5 border-t border-white/10">
          {[
            { id: "trim" as const, label: "Trim", icon: Scissors },
            { id: "adjust" as const, label: "Adjust", icon: SlidersHorizontal },
            { id: "filter" as const, label: "Filter", icon: Sparkles },
            { id: "speed" as const, label: "Speed", icon: Gauge },
            { id: "text" as const, label: "Text", icon: Type },
          ].map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium cursor-pointer transition-colors ${
                  active ? "text-blue-400" : "text-white/60 hover:text-white"
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
