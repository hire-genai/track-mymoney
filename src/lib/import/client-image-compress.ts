// Client-only. Shrink a receipt image to ≤ 500 KB before upload so users
// don't bump planLimits.maxReceiptBytes and vision-token cost stays bounded.
// Server-side preprocessing (src/lib/import/image-preprocess.ts) is kept as a
// belt-and-braces path — this just gets us most of the way for free.

const TARGET_BYTES = 500 * 1024;
const MAX_LONG_EDGE = 1600;
const MIN_LONG_EDGE = 900; // matches server MIN_LONG_EDGE — OCR needs legible glyphs

export interface CompressResult {
  file: File;
  originalBytes: number;
  finalBytes: number;
  skipped: boolean;
}

/**
 * Compress a receipt image to ≤ 500 KB client-side. Returns the input
 * unchanged for already-small files, PDFs, HEIC/HEIF, and any error path.
 */
export async function compressImageTo500KB(file: File): Promise<CompressResult> {
  const originalBytes = file.size;
  const mime = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();

  // PDFs: never touch.
  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    return { file, originalBytes, finalBytes: originalBytes, skipped: true };
  }
  // HEIC / HEIF: browsers can't decode — server will handle via sharp.
  if (mime.includes("heic") || mime.includes("heif") || /\.(heic|heif)$/.test(name)) {
    return { file, originalBytes, finalBytes: originalBytes, skipped: true };
  }
  // Non-image or already small: fast-path.
  if (!mime.startsWith("image/") && !/\.(jpe?g|png|webp|gif|bmp)$/.test(name)) {
    return { file, originalBytes, finalBytes: originalBytes, skipped: true };
  }
  if (originalBytes <= TARGET_BYTES) {
    return { file, originalBytes, finalBytes: originalBytes, skipped: true };
  }

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const srcLong = Math.max(bitmap.width, bitmap.height);
    let currentLong = Math.min(srcLong, MAX_LONG_EDGE);
    let best: Blob | null = null;

    while (true) {
      const scale = currentLong / srcLong;
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = makeCanvas(w, h);
      const ctx = get2d(canvas);
      ctx.drawImage(bitmap, 0, 0, w, h);

      let fitAtThisSize: Blob | null = null;
      for (let q = 0.85; q >= 0.5 - 1e-6; q -= 0.05) {
        const blob = await encodeJpeg(canvas, q);
        if (!blob) continue;
        if (blob.size <= TARGET_BYTES) {
          fitAtThisSize = blob;
          break;
        }
        best = blob;
      }
      if (fitAtThisSize) {
        best = fitAtThisSize;
        break;
      }
      if (currentLong <= MIN_LONG_EDGE) break;
      currentLong = Math.max(MIN_LONG_EDGE, Math.round(currentLong * 0.85));
    }

    bitmap.close?.();
    if (!best) return { file, originalBytes, finalBytes: originalBytes, skipped: true };

    const outName = replaceExt(file.name || "receipt", ".jpg");
    const out = new File([best], outName, { type: "image/jpeg", lastModified: Date.now() });
    return { file: out, originalBytes, finalBytes: out.size, skipped: false };
  } catch {
    return { file, originalBytes, finalBytes: originalBytes, skipped: true };
  }
}

function makeCanvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function get2d(c: OffscreenCanvas | HTMLCanvasElement): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  return ctx as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
}

async function encodeJpeg(c: OffscreenCanvas | HTMLCanvasElement, quality: number): Promise<Blob | null> {
  if ("convertToBlob" in c) {
    try {
      return await (c as OffscreenCanvas).convertToBlob({ type: "image/jpeg", quality });
    } catch {
      return null;
    }
  }
  return new Promise<Blob | null>((resolve) => {
    (c as HTMLCanvasElement).toBlob((b) => resolve(b), "image/jpeg", quality);
  });
}

function replaceExt(name: string, newExt: string): string {
  const dot = name.lastIndexOf(".");
  return (dot > 0 ? name.slice(0, dot) : name) + newExt;
}
