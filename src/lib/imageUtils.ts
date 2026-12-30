export interface ProcessedImage {
  displayDataUrl: string;
  thumbDataUrl: string;
  analysisDataUrl: string;
  width: number;
  height: number;
  mimeType: string;
  dominantColor: string;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image file."));
    img.src = src;
  });
}

function renderResized(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): string {
  const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context unavailable.");
  }
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
}

function extractDominantColor(img: HTMLImageElement): string {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "#64748B";
    ctx.drawImage(img, 0, 0, 16, 16);
    const { data } = ctx.getImageData(0, 0, 16, 16);
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count += 1;
    }
    if (!count) return "#64748B";
    const toHex = (v: number) => Math.round(v / count).toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  } catch {
    return "#64748B";
  }
}

export async function processUploadedFile(file: File): Promise<ProcessedImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const displayDataUrl = renderResized(img, 1440, 0.84);
    const thumbDataUrl = renderResized(img, 640, 0.78);
    const analysisDataUrl = renderResized(img, 512, 0.68);
    const dominantColor = extractDominantColor(img);
    return {
      displayDataUrl,
      thumbDataUrl,
      analysisDataUrl,
      width: img.naturalWidth,
      height: img.naturalHeight,
      mimeType: "image/jpeg",
      dominantColor,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function imageSrcToAnalysisBase64(src: string): Promise<{
  imageBase64: string;
  mimeType: string;
}> {
  if (src.startsWith("data:")) {
    const commaIdx = src.indexOf(",");
    const header = src.slice(0, commaIdx);
    const mimeMatch = header.match(/data:([^;]+);/);
    return {
      imageBase64: src.slice(commaIdx + 1),
      mimeType: mimeMatch ? mimeMatch[1] : "image/jpeg",
    };
  }

  const img = await loadImageElement(src);
  const dataUrl = renderResized(img, 960, 0.78);
  const commaIdx = dataUrl.indexOf(",");
  return {
    imageBase64: dataUrl.slice(commaIdx + 1),
    mimeType: "image/jpeg",
  };
}

export async function createCloudPreviewPair(
  src: string,
  qualityMode: "standard" | "compact" = "standard"
): Promise<{ dataUrl: string; thumbDataUrl: string } | null> {
  try {
    const img = await loadImageElement(src);
    const displaySteps: Array<[number, number]> =
      qualityMode === "compact"
        ? [
            [640, 0.58],
            [512, 0.52],
            [420, 0.48],
          ]
        : [
            [960, 0.72],
            [800, 0.65],
            [640, 0.58],
            [480, 0.52],
          ];
    let dataUrl = "";
    for (const [maxDim, quality] of displaySteps) {
      const candidate = renderResized(img, maxDim, quality);
      if (candidate.length <= 245000 && candidate.startsWith("data:image/jpeg;base64,")) {
        dataUrl = candidate;
        break;
      }
    }
    if (!dataUrl) return null;

    const thumbSteps: Array<[number, number]> = [
      [420, 0.65],
      [320, 0.56],
      [240, 0.5],
    ];
    let thumbDataUrl = "";
    for (const [maxDim, quality] of thumbSteps) {
      const candidate = renderResized(img, maxDim, quality);
      if (candidate.length <= 85000 && candidate.startsWith("data:image/jpeg;base64,")) {
        thumbDataUrl = candidate;
        break;
      }
    }
    if (!thumbDataUrl) return null;

    return { dataUrl, thumbDataUrl };
  } catch {
    return null;
  }
}

export function formatPhotoDate(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatMonthHeading(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "Recent";
  return date.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

export function formatFileSize(bytes: number): string {
  if (!bytes) return "Sample";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function cleanTitleFromFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, "");
  const cleaned = withoutExt.replace(/[_-]+/g, " ").trim();
  if (!cleaned) return "New Photo";
  return cleaned.slice(0, 48).replace(/\b\w/g, (ch) => ch.toUpperCase());
}
