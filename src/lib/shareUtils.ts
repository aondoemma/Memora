import { getVideoBlob } from "./storage";
import type { PhotoRecord } from "../types";

export interface SharePhotosResult {
  status: "shared" | "downloaded" | "cancelled" | "error";
  message: string;
}

function sanitizeFilename(title: string, mimeType: string, index?: number): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "memora-media";
  const ext = mimeType.includes("webm")
    ? "webm"
    : mimeType.includes("mp4")
      ? "mp4"
      : mimeType.includes("quicktime")
        ? "mov"
        : mimeType.includes("png")
          ? "png"
          : mimeType.includes("webp")
            ? "webp"
            : "jpg";
  return index !== undefined ? `${base}-${index + 1}.${ext}` : `${base}.${ext}`;
}

async function photoToShareFile(photo: PhotoRecord, index?: number): Promise<File> {
  if (photo.mediaType === "video") {
    if (photo.nativeVideoUrl) {
      const response = await fetch(photo.nativeVideoUrl);
      if (!response.ok) {
        throw new Error(`Could not load video "${photo.title}" from this device.`);
      }
      const videoBlob = await response.blob();
      const mime = videoBlob.type || photo.mimeType || "video/mp4";
      return new File([videoBlob], sanitizeFilename(photo.title, mime, index), { type: mime });
    }
    if (photo.videoBlobId) {
      const videoBlob = await getVideoBlob(photo.videoBlobId);
      if (!videoBlob) {
        throw new Error(`Could not load video "${photo.title}" from this device.`);
      }
      const mime = videoBlob.type || photo.mimeType || "video/mp4";
      return new File([videoBlob], sanitizeFilename(photo.title, mime, index), { type: mime });
    }
  }
  const response = await fetch(photo.src);
  if (!response.ok) {
    throw new Error(`Could not read "${photo.title}" for sharing.`);
  }
  const blob = await response.blob();
  const rawMime = blob.type || photo.mimeType || "image/jpeg";
  const safeMime =
    rawMime === "image/png" || rawMime === "image/webp" || rawMime === "image/jpeg"
      ? rawMime
      : "image/jpeg";
  const filename = sanitizeFilename(photo.title, safeMime, index);
  return new File([blob], filename, { type: safeMime });
}

function triggerDownload(blobUrl: string, filename: string) {
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function sharePhotosNative(photos: PhotoRecord[]): Promise<SharePhotosResult> {
  if (photos.length === 0) {
    return { status: "error", message: "Select at least one photo to share." };
  }

  try {
    const files = await Promise.all(
      photos.map((photo, idx) =>
        photoToShareFile(photo, photos.length > 1 ? idx : undefined)
      )
    );

    const shareTitle =
      photos.length === 1 ? photos[0].title : `${photos.length} photos from Memora`;
    const shareText =
      photos.length === 1
        ? photos[0].sceneDescription || photos[0].title
        : `Shared from Memora`;

    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };

    if (typeof nav.share === "function") {
      const fileShareData: ShareData = {
        files,
        title: shareTitle,
      };
      if (!nav.canShare || nav.canShare(fileShareData)) {
        try {
          await nav.share({
            files,
            title: shareTitle,
            text: shareText,
          });
          return {
            status: "shared",
            message:
              photos.length === 1
                ? "Photo shared"
                : `Shared ${photos.length} photos`,
          };
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return { status: "cancelled", message: "" };
          }
          // Fall through to download fallback if native share failed unexpectedly
        }
      }
    }

    // Fallback on browsers/desktops without Web Share file support: download the image file(s)
    for (const file of files) {
      const objUrl = URL.createObjectURL(file);
      triggerDownload(objUrl, file.name);
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 5_000);
    }
    return {
      status: "downloaded",
      message:
        files.length === 1
          ? "Saved photo so you can share it in any app"
          : `Saved ${files.length} photos so you can share them in any app`,
    };
  } catch (err) {
    console.error("Failed to share photos:", err);
    return {
      status: "error",
      message:
        err instanceof Error ? err.message : "Could not prepare photo for sharing.",
    };
  }
}
