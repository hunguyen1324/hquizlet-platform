// Client-side WebP compression & resizing for Flashcard, Quiz, and Thumbnail uploads.
// Reduces storage footprint and Cloudflare Tunnel upload bandwidth by ~60–80%.

export type OptimizeImageOptions = {
  maxDimension?: number;
  quality?: number;
};

const COMPRESSIBLE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export function fitDimensions(
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number; resized: boolean } {
  if (width <= 0 || height <= 0 || maxDimension <= 0) {
    return { width, height, resized: false };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width, height, resized: false };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    resized: true,
  };
}

export function replaceExtWithWebp(filename: string): string {
  const trimmed = filename.trim() || "image";
  const dot = trimmed.lastIndexOf(".");
  if (dot <= 0) return `${trimmed}.webp`;
  return `${trimmed.slice(0, dot)}.webp`;
}

/**
 * Resizes large JPEG/PNG/WebP images to at most `maxDimension` (default 1600px)
 * and re-encodes them as WebP (default quality 0.85).
 * Skips GIFs/SVGs, falls back gracefully if canvas/WebP encoding is unavailable,
 * and keeps the original file if WebP does not save bytes (and no resize was needed).
 */
export async function optimizeUploadImage(
  file: File,
  options: OptimizeImageOptions = {},
): Promise<File> {
  const maxDimension = options.maxDimension ?? 1600;
  const quality = options.quality ?? 0.85;

  if (!COMPRESSIBLE_MIME.has(file.type)) {
    return file;
  }
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const target = fitDimensions(bitmap.width, bitmap.height, maxDimension);

    // Already small WebP that needs no resize: pass through untouched.
    if (file.type === "image/webp" && !target.resized && file.size <= 250 * 1024) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(bitmap, 0, 0, target.width, target.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), "image/webp", quality),
    );
    if (!blob || blob.type !== "image/webp") {
      return file;
    }
    if (!target.resized && blob.size >= file.size) {
      return file;
    }

    return new File([blob], replaceExtWithWebp(file.name), {
      type: "image/webp",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    bitmap?.close?.();
  }
}
