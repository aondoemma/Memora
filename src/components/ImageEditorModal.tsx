import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Crop,
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  Loader2,
  Paintbrush,
  Redo2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import type { PhotoRecord } from "../types";

type EditorTab = "adjust" | "filters" | "crop" | "draw" | "text";
type AspectPreset = "original" | "1:1" | "4:3" | "3:4" | "4:5" | "16:9" | "9:16";

interface Adjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  exposure: number;
  highlights: number;
  shadows: number;
  warmth: number;
  tint: number;
  vibrance: number;
  sharpness: number;
  fade: number;
  vignette: number;
  grain: number;
  blur: number;
}

interface DrawStroke {
  color: string;
  size: number;
  opacity: number;
  points: Array<{ x: number; y: number }>; // normalized 0..1 on rendered image
}

interface TextOverlay {
  text: string;
  color: string;
  size: number;
  x: number; // 0..1
  y: number; // 0..1
  bg: boolean;
  bold: boolean;
}

interface EditState {
  filterId: string;
  adjustments: Adjustments;
  rotation: number; // 0, 90, 180, 270
  straighten: number; // -45..45
  flipH: boolean;
  flipV: boolean;
  aspect: AspectPreset;
  strokes: DrawStroke[];
  overlay: TextOverlay;
}

const DEFAULT_ADJUSTMENTS: Adjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  highlights: 0,
  shadows: 0,
  warmth: 0,
  tint: 0,
  vibrance: 0,
  sharpness: 0,
  fade: 0,
  vignette: 0,
  grain: 0,
  blur: 0,
};

const DEFAULT_STATE: EditState = {
  filterId: "original",
  adjustments: { ...DEFAULT_ADJUSTMENTS },
  rotation: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
  aspect: "original",
  strokes: [],
  overlay: {
    text: "",
    color: "#FFFFFF",
    size: 40,
    x: 0.5,
    y: 0.82,
    bg: false,
    bold: true,
  },
};

const FILTER_PRESETS: Array<{
  id: string;
  label: string;
  patch: Partial<Adjustments>;
  css: string;
}> = [
  { id: "original", label: "Original", patch: {}, css: "none" },
  {
    id: "vivid",
    label: "Vivid",
    patch: { contrast: 14, saturation: 28, vibrance: 20 },
    css: "contrast(1.14) saturate(1.32)",
  },
  {
    id: "warm",
    label: "Warm",
    patch: { warmth: 28, brightness: 4, saturation: 10 },
    css: "sepia(0.2) saturate(1.15) brightness(1.04)",
  },
  {
    id: "cool",
    label: "Cool",
    patch: { warmth: -26, tint: 8, brightness: 2 },
    css: "hue-rotate(12deg) saturate(0.95) brightness(1.02)",
  },
  {
    id: "matte",
    label: "Matte",
    patch: { fade: 28, contrast: -10, saturation: -12 },
    css: "contrast(0.9) saturate(0.88) brightness(1.04)",
  },
  {
    id: "film",
    label: "Film",
    patch: { warmth: 12, fade: 18, grain: 24, contrast: 12 },
    css: "sepia(0.14) contrast(1.12) brightness(0.98)",
  },
  {
    id: "bw",
    label: "B&W",
    patch: { saturation: -100, contrast: 18 },
    css: "grayscale(1) contrast(1.18)",
  },
  {
    id: "noir",
    label: "Noir",
    patch: { saturation: -100, contrast: 42, vignette: 35, brightness: -8 },
    css: "grayscale(1) contrast(1.42) brightness(0.92)",
  },
  {
    id: "sepia",
    label: "Sepia",
    patch: { warmth: 45, saturation: -35, contrast: 8, fade: 10 },
    css: "sepia(0.75) contrast(1.08)",
  },
  {
    id: "golden",
    label: "Golden",
    patch: { warmth: 38, exposure: 10, highlights: 12, saturation: 16 },
    css: "sepia(0.24) saturate(1.25) brightness(1.08)",
  },
  {
    id: "moody",
    label: "Moody",
    patch: { exposure: -12, contrast: 22, saturation: -20, vignette: 30 },
    css: "brightness(0.88) contrast(1.22) saturate(0.8)",
  },
  {
    id: "vintage",
    label: "Vintage",
    patch: { warmth: 22, fade: 24, grain: 30, vignette: 24, saturation: -22 },
    css: "sepia(0.32) contrast(0.92) brightness(0.97)",
  },
  {
    id: "crisp",
    label: "Crisp",
    patch: { sharpness: 40, contrast: 18, vibrance: 14 },
    css: "contrast(1.18) saturate(1.14)",
  },
  {
    id: "pastel",
    label: "Pastel",
    patch: { brightness: 10, contrast: -12, saturation: 10, fade: 20 },
    css: "brightness(1.1) contrast(0.88) saturate(1.06)",
  },
];

const ADJUSTMENT_SLIDERS: Array<{
  key: keyof Adjustments;
  label: string;
  min: number;
  max: number;
}> = [
  { key: "exposure", label: "Exposure", min: -50, max: 50 },
  { key: "brightness", label: "Brightness", min: -50, max: 50 },
  { key: "contrast", label: "Contrast", min: -50, max: 50 },
  { key: "highlights", label: "Highlights", min: -50, max: 50 },
  { key: "shadows", label: "Shadows", min: -50, max: 50 },
  { key: "saturation", label: "Saturation", min: -100, max: 100 },
  { key: "vibrance", label: "Vibrance", min: -50, max: 50 },
  { key: "warmth", label: "Warmth", min: -50, max: 50 },
  { key: "tint", label: "Tint", min: -50, max: 50 },
  { key: "sharpness", label: "Sharpness", min: 0, max: 100 },
  { key: "fade", label: "Fade", min: 0, max: 60 },
  { key: "vignette", label: "Vignette", min: 0, max: 80 },
  { key: "grain", label: "Film Grain", min: 0, max: 60 },
  { key: "blur", label: "Blur", min: 0, max: 15 },
];

const ASPECT_PRESETS: Array<{ id: AspectPreset; label: string; ratio: number | null }> = [
  { id: "original", label: "Original", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
];

const COLOR_SWATCHES = [
  "#FFFFFF",
  "#000000",
  "#EF4444",
  "#F59E0B",
  "#10B981",
  "#3B82F6",
  "#8B5CF6",
  "#EC4899",
];

function computeCropRect(
  srcW: number,
  srcH: number,
  aspect: AspectPreset
): { sx: number; sy: number; sw: number; sh: number } {
  const target = ASPECT_PRESETS.find((p) => p.id === aspect)?.ratio;
  if (!target) return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  const current = srcW / srcH;
  if (Math.abs(current - target) < 0.01) return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  if (current > target) {
    const sw = Math.round(srcH * target);
    return { sx: Math.round((srcW - sw) / 2), sy: 0, sw, sh: srcH };
  }
  const sh = Math.round(srcW / target);
  return { sx: 0, sy: Math.round((srcH - sh) / 2), sw: srcW, sh };
}

function buildFilterString(adj: Adjustments): string {
  const brightness = Math.max(0.2, 1 + (adj.brightness + adj.exposure * 0.8 + adj.highlights * 0.2 + adj.shadows * 0.25) / 100);
  const contrast = Math.max(0.2, 1 + (adj.contrast + adj.sharpness * 0.22 - adj.fade * 0.45) / 100);
  const saturate = Math.max(0, 1 + (adj.saturation + adj.vibrance * 0.65) / 100);
  const parts = [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${contrast.toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
  ];
  if (adj.blur > 0) parts.push(`blur(${(adj.blur * 0.6).toFixed(2)}px)`);
  if (adj.warmth > 0) parts.push(`sepia(${(adj.warmth / 130).toFixed(3)})`);
  if (adj.warmth < 0) parts.push(`hue-rotate(${Math.round(-adj.warmth * 0.45)}deg)`);
  if (adj.tint !== 0) parts.push(`hue-rotate(${Math.round(adj.tint * 0.55)}deg)`);
  return parts.join(" ");
}

function renderEditToCanvas(
  img: HTMLImageElement,
  state: EditState,
  canvas: HTMLCanvasElement,
  maxDimension: number,
  showOriginalOnly = false
) {
  const naturalW = img.naturalWidth || 800;
  const naturalH = img.naturalHeight || 600;
  const rotated90 = state.rotation === 90 || state.rotation === 270;
  const baseW = rotated90 ? naturalH : naturalW;
  const baseH = rotated90 ? naturalW : naturalH;

  const crop = showOriginalOnly
    ? { sx: 0, sy: 0, sw: baseW, sh: baseH }
    : computeCropRect(baseW, baseH, state.aspect);

  const scale = Math.min(1, maxDimension / Math.max(crop.sw, crop.sh, 1));
  const outW = Math.max(1, Math.round(crop.sw * scale));
  const outH = Math.max(1, Math.round(crop.sh * scale));

  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, outW, outH);

  if (showOriginalOnly) {
    ctx.drawImage(img, 0, 0, outW, outH);
    return;
  }

  // Render rotated/flipped base first onto an offscreen canvas so crop + straighten stay exact
  const transformed = document.createElement("canvas");
  transformed.width = outW;
  transformed.height = outH;
  const tCtx = transformed.getContext("2d");
  if (!tCtx) return;

  tCtx.save();
  tCtx.filter = buildFilterString(state.adjustments);
  tCtx.translate(outW / 2, outH / 2);

  // Compute straighten zoom so corners never show empty bars
  const rad = (state.straighten * Math.PI) / 180;
  const zoom =
    state.straighten !== 0
      ? 1 + Math.abs(Math.sin(rad)) * (Math.max(outW, outH) / Math.min(outW, outH)) * 0.72
      : 1;

  tCtx.scale(state.flipH ? -zoom : zoom, state.flipV ? -zoom : zoom);
  tCtx.rotate(((state.rotation + state.straighten) * Math.PI) / 180);

  // Fit source image cleanly into the cropped target frame
  const srcAspect = naturalW / naturalH;
  const dstAspect = rotated90 ? outH / outW : outW / outH;
  let drawW = rotated90 ? outH : outW;
  let drawH = rotated90 ? outW : outH;
  if (srcAspect > dstAspect) {
    drawW = drawH * srcAspect;
  } else {
    drawH = drawW / srcAspect;
  }
  tCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  tCtx.restore();

  ctx.drawImage(transformed, 0, 0);

  // Warmth / tint subtle color glaze
  if (Math.abs(state.adjustments.warmth) > 4) {
    ctx.save();
    ctx.fillStyle =
      state.adjustments.warmth > 0
        ? `rgba(255, 165, 65, ${(state.adjustments.warmth / 360).toFixed(3)})`
        : `rgba(80, 155, 255, ${(-state.adjustments.warmth / 340).toFixed(3)})`;
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // Highlights / Shadows gentle tonal curve pass
  if (state.adjustments.fade > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(24, 24, 28, ${(state.adjustments.fade / 240).toFixed(3)})`;
    ctx.globalCompositeOperation = "lighten";
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // Vignette
  if (state.adjustments.vignette > 0) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      outW / 2,
      outH / 2,
      Math.min(outW, outH) * 0.25,
      outW / 2,
      outH / 2,
      Math.hypot(outW, outH) * 0.56
    );
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, `rgba(0,0,0,${(state.adjustments.vignette / 100).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // Film grain
  if (state.adjustments.grain > 0) {
    ctx.save();
    const density = Math.round((outW * outH * state.adjustments.grain) / 28000);
    const alpha = Math.min(0.22, state.adjustments.grain / 260);
    for (let i = 0; i < Math.min(density, 4500); i += 1) {
      const gx = Math.random() * outW;
      const gy = Math.random() * outH;
      const bright = Math.random() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgba(${bright},${bright},${bright},${alpha.toFixed(3)})`;
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
    ctx.restore();
  }

  // Freehand draw strokes
  for (const stroke of state.strokes) {
    if (stroke.points.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.globalAlpha = stroke.opacity;
    ctx.lineWidth = Math.max(2, (stroke.size / 600) * Math.max(outW, outH));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(stroke.points[0].x * outW, stroke.points[0].y * outH);
    for (let i = 1; i < stroke.points.length; i += 1) {
      ctx.lineTo(stroke.points[i].x * outW, stroke.points[i].y * outH);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Text overlay
  if (state.overlay.text.trim()) {
    ctx.save();
    const fontSize = Math.max(
      14,
      Math.round((state.overlay.size / 640) * Math.max(outW, outH))
    );
    ctx.font = `${state.overlay.bold ? "700" : "500"} ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const text = state.overlay.text.trim();
    const tx = state.overlay.x * outW;
    const ty = state.overlay.y * outH;

    if (state.overlay.bg) {
      const metrics = ctx.measureText(text);
      const padX = fontSize * 0.48;
      const padY = fontSize * 0.28;
      const bw = metrics.width + padX * 2;
      const bh = fontSize + padY * 2;
      ctx.fillStyle = "rgba(0,0,0,0.68)";
      const r = Math.min(14, bh / 2);
      ctx.beginPath();
      ctx.roundRect(tx - bw / 2, ty - bh / 2, bw, bh, r);
      ctx.fill();
    } else {
      ctx.shadowColor = "rgba(0,0,0,0.75)";
      ctx.shadowBlur = 10;
    }

    ctx.fillStyle = state.overlay.color;
    ctx.fillText(text, tx, ty, outW * 0.92);
    ctx.restore();
  }
}

interface ImageEditorModalProps {
  photo: PhotoRecord;
  onClose: () => void;
  onSaveReplace: (updated: PhotoRecord) => void;
  onSaveCopy: (copy: PhotoRecord) => void;
}

export function ImageEditorModal({
  photo,
  onClose,
  onSaveReplace,
  onSaveCopy,
}: ImageEditorModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const drawingRef = useRef<DrawStroke | null>(null);

  const [imgLoaded, setImgLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<EditorTab>("adjust");
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [history, setHistory] = useState<EditState[]>([DEFAULT_STATE]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [liveState, setLiveState] = useState<EditState>(DEFAULT_STATE);

  const [brushColor, setBrushColor] = useState("#EF4444");
  const [brushSize, setBrushSize] = useState(8);
  const [brushOpacity, setBrushOpacity] = useState(1);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.src = photo.src;
  }, [photo.src]);

  useEffect(() => {
    if (!imgLoaded || !imgRef.current || !canvasRef.current) return;
    renderEditToCanvas(imgRef.current, liveState, canvasRef.current, 1080, compareOriginal);
  }, [imgLoaded, liveState, compareOriginal]);

  const commitState = useCallback(
    (next: EditState) => {
      setLiveState(next);
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const updated = [...sliced, next].slice(-30);
        setHistoryIdx(updated.length - 1);
        return updated;
      });
    },
    [historyIdx]
  );

  const handleUndo = () => {
    if (historyIdx <= 0) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    setLiveState(history[nextIdx]);
  };

  const handleRedo = () => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    setLiveState(history[nextIdx]);
  };

  const handleResetAll = () => {
    commitState(DEFAULT_STATE);
  };

  const handleApplyFilter = (filterId: string) => {
    const preset = FILTER_PRESETS.find((f) => f.id === filterId);
    if (!preset) return;
    commitState({
      ...liveState,
      filterId,
      adjustments: { ...DEFAULT_ADJUSTMENTS, ...preset.patch },
    });
  };

  const updateAdjustment = (key: keyof Adjustments, val: number) => {
    setLiveState((prev) => ({
      ...prev,
      adjustments: { ...prev.adjustments, [key]: val },
    }));
  };

  const commitCurrentLive = () => {
    commitState(liveState);
  };

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTab !== "draw") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    drawingRef.current = {
      color: brushColor,
      size: brushSize,
      opacity: brushOpacity,
      points: [pt],
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTab !== "draw" || !drawingRef.current) return;
    const pt = getNormalizedPoint(e);
    drawingRef.current.points.push(pt);
    const activeStroke = { ...drawingRef.current, points: [...drawingRef.current.points] };
    setLiveState((prev) => ({
      ...prev,
      strokes: [
        ...history[historyIdx].strokes,
        activeStroke,
      ],
    }));
  };

  const handleCanvasPointerUp = () => {
    if (activeTab !== "draw" || !drawingRef.current) return;
    const finished = drawingRef.current;
    drawingRef.current = null;
    if (finished.points.length >= 2) {
      commitState({
        ...liveState,
        strokes: [...history[historyIdx].strokes, finished],
      });
    }
  };

  const exportFinalDataUrls = () => {
    if (!imgRef.current) throw new Error("Image not ready");
    const displayCanvas = document.createElement("canvas");
    renderEditToCanvas(imgRef.current, liveState, displayCanvas, 1440, false);
    const thumbCanvas = document.createElement("canvas");
    renderEditToCanvas(imgRef.current, liveState, thumbCanvas, 640, false);
    return {
      displayDataUrl: displayCanvas.toDataURL("image/jpeg", 0.88),
      thumbDataUrl: thumbCanvas.toDataURL("image/jpeg", 0.8),
      width: displayCanvas.width,
      height: displayCanvas.height,
    };
  };

  const handleSave = (asCopy: boolean) => {
    if (!imgLoaded || saving) return;
    setSaving(true);
    try {
      const { displayDataUrl, thumbDataUrl, width, height } = exportFinalDataUrls();
      if (asCopy) {
        const copy: PhotoRecord = {
          ...photo,
          id: `edit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: `${photo.title} (Edited)`.slice(0, 120),
          src: displayDataUrl,
          thumbSrc: thumbDataUrl,
          mimeType: "image/jpeg",
          width,
          height,
          isSample: false,
          uploadedAt: Date.now(),
          dateTaken: new Date().toISOString().slice(0, 10),
        };
        onSaveCopy(copy);
      } else {
        onSaveReplace({
          ...photo,
          src: displayDataUrl,
          thumbSrc: thumbDataUrl,
          mimeType: "image/jpeg",
          width,
          height,
          isSample: false,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const tabs: Array<{ id: EditorTab; label: string; icon: typeof SlidersHorizontal }> = useMemo(
    () => [
      { id: "adjust", label: "Adjust", icon: SlidersHorizontal },
      { id: "filters", label: "Filters", icon: Sparkles },
      { id: "crop", label: "Crop", icon: Crop },
      { id: "draw", label: "Draw", icon: Paintbrush },
      { id: "text", label: "Text", icon: Type },
    ],
    []
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit photo"
      className="fixed inset-0 z-[60] flex flex-col bg-[#08090D] text-white"
    >
      {/* Top Action Bar */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-1.5 border-b border-white/10 px-2 sm:px-3 pt-[env(safe-area-inset-top,0px)] overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancel editing"
          className="h-9 w-9 sm:h-10 sm:w-10 shrink-0 inline-flex items-center justify-center rounded-xl text-white/90 hover:bg-white/10 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            aria-label="Undo"
            className="h-9 w-8 sm:h-9 sm:w-9 shrink-0 inline-flex items-center justify-center rounded-lg text-white/85 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
          >
            <Undo2 className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            aria-label="Redo"
            className="h-9 w-8 sm:h-9 sm:w-9 shrink-0 inline-flex items-center justify-center rounded-lg text-white/85 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
          >
            <Redo2 className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </button>
          <button
            type="button"
            onPointerDown={() => setCompareOriginal(true)}
            onPointerUp={() => setCompareOriginal(false)}
            onPointerLeave={() => setCompareOriginal(false)}
            aria-label="Hold to compare original"
            className="h-9 px-2 sm:px-2.5 shrink-0 inline-flex items-center gap-1 rounded-lg text-xs font-medium text-white/85 hover:bg-white/10 cursor-pointer"
          >
            <Eye className="h-4 w-4" />
            <span className="hidden sm:inline">Original</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!imgLoaded || saving}
            onClick={() => handleSave(true)}
            className="h-9 shrink-0 rounded-lg border border-white/20 px-2.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <span className="sm:hidden">Copy</span>
            <span className="hidden sm:inline">Save Copy</span>
          </button>
          <button
            type="button"
            disabled={!imgLoaded || saving}
            onClick={() => handleSave(false)}
            className="h-9 shrink-0 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 sm:px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Save
          </button>
        </div>
      </div>

      {/* Live Canvas Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-3 min-h-0 select-none">
        {!imgLoaded ? (
          <Loader2 className="h-6 w-6 animate-spin text-white/60" />
        ) : (
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            className={`max-h-full max-w-full rounded-md shadow-2xl ${
              activeTab === "draw" ? "cursor-crosshair touch-none" : ""
            }`}
          />
        )}
        {compareOriginal && (
          <span className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-[11px] font-medium text-white">
            Original
          </span>
        )}
      </div>

      {/* Controls Tray */}
      <div className="shrink-0 border-t border-white/10 bg-[#111319] pb-safe">
        <div className="max-h-[210px] overflow-y-auto px-4 py-3">
          {activeTab === "adjust" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                  Light, Color & Tone
                </span>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                >
                  Reset All
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                {ADJUSTMENT_SLIDERS.map(({ key, label, min, max }) => {
                  const val = liveState.adjustments[key];
                  return (
                    <label key={key} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-white/80">{label}</span>
                        <span className="tabular-nums text-white/50">{val}</span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        value={val}
                        onChange={(e) => updateAdjustment(key, Number(e.target.value))}
                        onPointerUp={commitCurrentLive}
                        onTouchEnd={commitCurrentLive}
                        className="w-full accent-blue-500 cursor-pointer"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "filters" && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {FILTER_PRESETS.map((preset) => {
                const active = liveState.filterId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyFilter(preset.id)}
                    className={`shrink-0 flex flex-col items-center gap-1.5 rounded-xl p-1.5 border transition-colors cursor-pointer ${
                      active
                        ? "border-blue-500 bg-blue-500/15"
                        : "border-transparent hover:bg-white/5"
                    }`}
                  >
                    <img
                      src={photo.thumbSrc || photo.src}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      style={{ filter: preset.css }}
                      className="h-14 w-14 rounded-lg object-cover"
                    />
                    <span className={`text-[11px] font-medium ${active ? "text-blue-400" : "text-white/75"}`}>
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === "crop" && (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    commitState({
                      ...liveState,
                      rotation: (liveState.rotation + 270) % 360,
                    })
                  }
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-medium hover:bg-white/15 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Left 90°
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitState({
                      ...liveState,
                      rotation: (liveState.rotation + 90) % 360,
                    })
                  }
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-medium hover:bg-white/15 cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5" /> Right 90°
                </button>
                <button
                  type="button"
                  onClick={() => commitState({ ...liveState, flipH: !liveState.flipH })}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-medium cursor-pointer ${
                    liveState.flipH ? "bg-blue-600 text-white" : "bg-white/10 hover:bg-white/15"
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" /> Flip H
                </button>
                <button
                  type="button"
                  onClick={() => commitState({ ...liveState, flipV: !liveState.flipV })}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-medium cursor-pointer ${
                    liveState.flipV ? "bg-blue-600 text-white" : "bg-white/10 hover:bg-white/15"
                  }`}
                >
                  <FlipVertical2 className="h-3.5 w-3.5" /> Flip V
                </button>
              </div>

              <label className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white/80">Straighten</span>
                  <span className="tabular-nums text-white/50">{liveState.straighten}°</span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  value={liveState.straighten}
                  onChange={(e) =>
                    setLiveState((prev) => ({ ...prev, straighten: Number(e.target.value) }))
                  }
                  onPointerUp={commitCurrentLive}
                  onTouchEnd={commitCurrentLive}
                  className="w-full accent-blue-500 cursor-pointer"
                />
              </label>

              <div className="flex flex-wrap gap-1.5">
                {ASPECT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => commitState({ ...liveState, aspect: preset.id })}
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-medium cursor-pointer ${
                      liveState.aspect === preset.id
                        ? "bg-blue-600 text-white"
                        : "bg-white/10 text-white/75 hover:bg-white/15"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === "draw" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-white/65">Draw directly on the photo above</p>
                {liveState.strokes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => commitState({ ...liveState, strokes: [] })}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Clear
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setBrushColor(hex)}
                    aria-label={`Brush color ${hex}`}
                    style={{ backgroundColor: hex }}
                    className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                      brushColor === hex ? "border-blue-400 scale-110" : "border-white/25"
                    }`}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-white/75">Brush Size ({brushSize})</span>
                  <input
                    type="range"
                    min={2}
                    max={28}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="accent-blue-500 cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-white/75">Opacity ({Math.round(brushOpacity * 100)}%)</span>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={brushOpacity}
                    onChange={(e) => setBrushOpacity(Number(e.target.value))}
                    className="accent-blue-500 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}

          {activeTab === "text" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={liveState.overlay.text}
                  onChange={(e) =>
                    setLiveState((prev) => ({
                      ...prev,
                      overlay: { ...prev.overlay, text: e.target.value },
                    }))
                  }
                  onBlur={commitCurrentLive}
                  placeholder="Type caption text..."
                  className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white placeholder:text-white/40 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    commitState({
                      ...liveState,
                      overlay: { ...liveState.overlay, bold: !liveState.overlay.bold },
                    })
                  }
                  className={`min-h-[40px] rounded-xl px-3 text-xs font-bold cursor-pointer ${
                    liveState.overlay.bold ? "bg-blue-600 text-white" : "bg-white/10 text-white/75"
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitState({
                      ...liveState,
                      overlay: { ...liveState.overlay, bg: !liveState.overlay.bg },
                    })
                  }
                  className={`min-h-[40px] rounded-xl px-3 text-xs font-medium cursor-pointer ${
                    liveState.overlay.bg ? "bg-blue-600 text-white" : "bg-white/10 text-white/75"
                  }`}
                >
                  Box
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() =>
                      commitState({
                        ...liveState,
                        overlay: { ...liveState.overlay, color: hex },
                      })
                    }
                    style={{ backgroundColor: hex }}
                    className={`h-6 w-6 rounded-full border-2 cursor-pointer ${
                      liveState.overlay.color === hex ? "border-blue-400 scale-110" : "border-white/25"
                    }`}
                  />
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="flex flex-col gap-1 text-[11px] text-white/70">
                  <span>Size ({liveState.overlay.size})</span>
                  <input
                    type="range"
                    min={18}
                    max={84}
                    value={liveState.overlay.size}
                    onChange={(e) =>
                      setLiveState((prev) => ({
                        ...prev,
                        overlay: { ...prev.overlay, size: Number(e.target.value) },
                      }))
                    }
                    onPointerUp={commitCurrentLive}
                    className="accent-blue-500 cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-white/70">
                  <span>Horizontal</span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.02}
                    value={liveState.overlay.x}
                    onChange={(e) =>
                      setLiveState((prev) => ({
                        ...prev,
                        overlay: { ...prev.overlay, x: Number(e.target.value) },
                      }))
                    }
                    onPointerUp={commitCurrentLive}
                    className="accent-blue-500 cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-white/70">
                  <span>Vertical</span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.92}
                    step={0.02}
                    value={liveState.overlay.y}
                    onChange={(e) =>
                      setLiveState((prev) => ({
                        ...prev,
                        overlay: { ...prev.overlay, y: Number(e.target.value) },
                      }))
                    }
                    onPointerUp={commitCurrentLive}
                    className="accent-blue-500 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Tool Tab Strip */}
        <div className="grid grid-cols-5 border-t border-white/10">
          {tabs.map(({ id, label, icon: Icon }) => {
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
