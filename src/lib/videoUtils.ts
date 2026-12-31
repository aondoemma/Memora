import type { VideoEditSettings } from "../types";

export const DEFAULT_VIDEO_EDITS: VideoEditSettings = {
  trimStart: 0,
  trimEnd: 0,
  playbackRate: 1,
  muted: false,
  rotation: 0,
  flipH: false,
  filter: "original",
  brightness: 100,
  contrast: 100,
  saturation: 100,
  captionText: "",
  captionColor: "#FFFFFF",
  captionPosition: "bottom",
  captionSize: 28,
};

export interface ProcessedVideo {
  posterDataUrl: string;
  analysisDataUrl: string;
  width: number;
  height: number;
  duration: number;
  dominantColor: string;
  mimeType: string;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const whole = Math.max(0, Math.round(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function buildVideoCssFilter(edits?: Partial<VideoEditSettings>): string {
  if (!edits) return "none";
  const brightness = edits.brightness ?? 100;
  const contrast = edits.contrast ?? 100;
  const saturation = edits.saturation ?? 100;
  const parts = [
    `brightness(${brightness}%)`,
    `contrast(${contrast}%)`,
    `saturate(${saturation}%)`,
  ];
  switch (edits.filter) {
    case "vivid":
      parts.push("contrast(112%)", "saturate(135%)");
      break;
    case "warm":
      parts.push("sepia(22%)", "saturate(115%)", "brightness(104%)");
      break;
    case "cool":
      parts.push("hue-rotate(14deg)", "saturate(92%)", "brightness(102%)");
      break;
    case "bw":
      parts.push("grayscale(100%)", "contrast(112%)");
      break;
    case "vintage":
      parts.push("sepia(38%)", "contrast(94%)", "brightness(96%)");
      break;
    case "cinema":
      parts.push("contrast(118%)", "saturate(88%)", "brightness(96%)");
      break;
    default:
      break;
  }
  return parts.join(" ");
}

function sampleDominantColor(ctx: CanvasRenderingContext2D, width: number, height: number): string {
  try {
    const tmp = document.createElement("canvas");
    tmp.width = 16;
    tmp.height = 16;
    const tCtx = tmp.getContext("2d");
    if (!tCtx) return "#475569";
    tCtx.drawImage(ctx.canvas, 0, 0, width, height, 0, 0, 16, 16);
    const { data } = tCtx.getImageData(0, 0, 16, 16);
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count += 1;
    }
    if (!count) return "#475569";
    const toHex = (v: number) => Math.round(v / count).toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  } catch {
    return "#475569";
  }
}

export async function extractVideoMetadataAndPoster(file: File): Promise<ProcessedVideo> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("Video metadata timed out.")), 15_000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error("Could not read this video format."));
      };
    });

    const width = video.videoWidth || 640;
    const height = video.videoHeight || 360;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;

    // Seek slightly into the clip for a representative poster frame
    const seekTarget = duration > 0.6 ? Math.min(0.5, duration * 0.1) : 0;
    if (seekTarget > 0) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2_500);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.currentTime = seekTarget;
      });
    }

    const scale = Math.min(1, 640 / Math.max(width, height, 1));
    const cw = Math.max(1, Math.round(width * scale));
    const ch = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas unavailable to capture video thumbnail.");
    }
    ctx.drawImage(video, 0, 0, cw, ch);
    const posterDataUrl = canvas.toDataURL("image/jpeg", 0.78);
    const analysisDataUrl = canvas.toDataURL("image/jpeg", 0.65);
    const dominantColor = sampleDominantColor(ctx, cw, ch);

    const lowerName = file.name.toLowerCase();
    const inferredMime =
      file.type && file.type.startsWith("video/")
        ? file.type
        : lowerName.endsWith(".webm")
          ? "video/webm"
          : lowerName.endsWith(".mov")
            ? "video/quicktime"
            : lowerName.endsWith(".3gp")
              ? "video/3gpp"
              : lowerName.endsWith(".mkv")
                ? "video/x-matroska"
                : "video/mp4";

    return {
      posterDataUrl,
      analysisDataUrl,
      width,
      height,
      duration,
      dominantColor,
      mimeType: inferredMime,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function exportEditedVideo(
  blob: Blob,
  edits: VideoEditSettings,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("This browser does not support video clip export. Your edits are still saved inside Memora.");
  }

  const objectUrl = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.src = objectUrl;
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = "anonymous";

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Could not decode video for export."));
    });

    const totalDur = video.duration || 0;
    const start = Math.max(0, Math.min(edits.trimStart || 0, Math.max(0, totalDur - 0.1)));
    const end =
      edits.trimEnd && edits.trimEnd > start ? Math.min(edits.trimEnd, totalDur) : totalDur;
    const clipDuration = Math.max(0.2, end - start);

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const maxEdge = 1280;
    const scale = Math.min(1, maxEdge / Math.max(vw, vh, 1));
    const rotated = edits.rotation === 90 || edits.rotation === 270;
    const outW = Math.round((rotated ? vh : vw) * scale);
    const outH = Math.round((rotated ? vw : vh) * scale);

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");

    const canvasStream = canvas.captureStream(30);
    const candidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "video/webm";
    const recorder = new MediaRecorder(canvasStream, {
      mimeType,
      videoBitsPerSecond: 2_500_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      recorder.onerror = () => reject(new Error("Video recording failed."));
    });

    video.playbackRate = edits.playbackRate || 1;
    video.currentTime = start;
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
    });

    const filterCss = buildVideoCssFilter(edits);
    let rafId = 0;

    const drawFrame = () => {
      ctx.save();
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, outW, outH);
      ctx.filter = filterCss;
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate((edits.rotation * Math.PI) / 180);
      if (edits.flipH) ctx.scale(-1, 1);
      const drawW = Math.round(vw * scale);
      const drawH = Math.round(vh * scale);
      ctx.drawImage(video, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      if (edits.captionText.trim()) {
        ctx.save();
        ctx.font = `700 ${Math.round(edits.captionSize * (outH / 720 + 0.35))}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const y =
          edits.captionPosition === "top"
            ? outH * 0.14
            : edits.captionPosition === "center"
              ? outH * 0.5
              : outH * 0.86;
        ctx.shadowColor = "rgba(0,0,0,0.75)";
        ctx.shadowBlur = 10;
        ctx.fillStyle = edits.captionColor || "#FFFFFF";
        ctx.fillText(edits.captionText.trim(), outW / 2, y, outW * 0.9);
        ctx.restore();
      }

      const elapsed = Math.max(0, video.currentTime - start);
      onProgress?.(Math.min(99, Math.round((elapsed / clipDuration) * 100)));

      if (video.currentTime >= end || video.ended || video.paused) {
        if (recorder.state === "recording") recorder.stop();
        return;
      }
      rafId = window.requestAnimationFrame(drawFrame);
    };

    recorder.start(120);
    await video.play();
    rafId = window.requestAnimationFrame(drawFrame);

    const output = await donePromise;
    window.cancelAnimationFrame(rafId);
    onProgress?.(100);
    return output;
  } finally {
    video.pause();
    URL.revokeObjectURL(objectUrl);
  }
}
