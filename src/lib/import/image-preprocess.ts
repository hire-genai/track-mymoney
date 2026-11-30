// Receipt image pre-processing. Phone photos of paper receipts arrive with
// cluttered backgrounds, perspective skew, and uneven lighting. We run a
// local two-stage pipeline before the vision model sees the bytes:
//
//   1. opencv-wasm: detect the largest 4-point contour (the receipt edge) and
//      perspective-warp it to a crisp rectangle (auto-crop + deskew in one).
//      If no plausible quad is found, skip warp and continue — never fail.
//   2. sharp: auto-rotate via EXIF, normalize contrast, slight brightness
//      lift, sharpen, re-encode as JPEG. HEIC/WEBP get converted so the
//      downstream vision model sees a supported type.
//
// Pre-processing must never block an otherwise valid upload: every failure
// path returns a best-effort buffer (at minimum the EXIF-rotated JPEG
// re-encode of the original) and a `warped: false` flag.

import sharp from "sharp";

type Stages = {
  decodeMs: number;
  warpMs: number;
  enhanceMs: number;
  warped: boolean;
};

export type PreprocessResult = {
  buf: Uint8Array<ArrayBuffer>;
  mime: string;
  stages: Stages;
};

const MIN_QUAD_AREA_RATIO = 0.25; // quad must cover at least 25% of the frame
const WORK_MAX_DIM = 1600; // downscale before opencv to keep wall-clock sane
const TARGET_MAX_BYTES = 1000 * 1024; // vision-payload ceiling (1000 KB)
const MIN_JPEG_QUALITY = 50;
const MIN_LONG_EDGE = 900; // never shrink below this — OCR needs legible glyphs

export async function preprocessReceiptImage(
  input: Uint8Array,
  _mime: string,
): Promise<PreprocessResult> {
  const t0 = performance.now();
  let decoded: { data: Buffer; info: sharp.OutputInfo } | null = null;
  try {
    decoded = await sharp(input).rotate().raw().toBuffer({ resolveWithObject: true });
  } catch {
    // Corrupt or unsupported input — return the original bytes as a best
    // effort. The vision step will produce its own error if it can't read
    // them. Mime stays whatever the caller sent.
    return {
      buf: copyToOwnBuffer(input),
      mime: _mime,
      stages: { decodeMs: performance.now() - t0, warpMs: 0, enhanceMs: 0, warped: false },
    };
  }
  const decodeMs = performance.now() - t0;

  // Stage 1 — perspective warp (opencv-wasm, dynamically imported so an
  // install hiccup or WASM load failure degrades to enhance-only).
  const tw0 = performance.now();
  let warpedRaw: { data: Buffer; width: number; height: number; channels: 1 | 2 | 3 | 4 } | null = null;
  try {
    warpedRaw = await perspectiveWarpToQuad(decoded.data, decoded.info);
  } catch {
    warpedRaw = null;
  }
  const warpMs = performance.now() - tw0;

  // Stage 2 — enhancement. Runs on the warped buffer when we have one,
  // otherwise on the original decoded buffer. We then iteratively shrink
  // (quality first, then dimensions) until the JPEG is ≤ TARGET_MAX_BYTES —
  // the vision model pays per-byte and most providers reject huge payloads.
  const te0 = performance.now();
  let out: Buffer;
  try {
    const srcW = warpedRaw ? warpedRaw.width : decoded.info.width;
    const srcH = warpedRaw ? warpedRaw.height : decoded.info.height;
    const rawOpts = warpedRaw
      ? { width: warpedRaw.width, height: warpedRaw.height, channels: warpedRaw.channels }
      : { width: decoded.info.width, height: decoded.info.height, channels: decoded.info.channels };
    const rawData = warpedRaw ? warpedRaw.data : decoded.data;
    out = await encodeUnderCap(rawData, rawOpts, srcW, srcH);
  } catch {
    // Re-encode failed — fall back to a plain JPEG of the decoded raw.
    try {
      out = await sharp(decoded.data, {
        raw: { width: decoded.info.width, height: decoded.info.height, channels: decoded.info.channels },
      })
        .jpeg({ quality: 85 })
        .toBuffer();
    } catch {
      return {
        buf: copyToOwnBuffer(input),
        mime: _mime,
        stages: { decodeMs, warpMs, enhanceMs: performance.now() - te0, warped: false },
      };
    }
  }
  const enhanceMs = performance.now() - te0;

  return {
    buf: toArrayBufferU8(out),
    mime: "image/jpeg",
    stages: { decodeMs, warpMs, enhanceMs, warped: warpedRaw != null },
  };
}

// --- Perspective warp (opencv-wasm) ---------------------------------------

type CvMat = {
  rows: number;
  cols: number;
  data: Uint8Array;
  data32S: Int32Array;
  delete(): void;
  size(): { width: number; height: number };
};
type CvPointVector = { get(i: number): { x: number; y: number }; size(): number; delete(): void };
type CvMatVector = { get(i: number): CvMat; size(): number; delete(): void };

async function perspectiveWarpToQuad(
  rgba: Buffer,
  info: sharp.OutputInfo,
): Promise<{ data: Buffer; width: number; height: number; channels: 1 | 2 | 3 | 4 } | null> {
  type CvModule = typeof import("opencv-wasm")["cv"];
  let cv: CvModule;
  try {
    ({ cv } = await import("opencv-wasm"));
  } catch {
    return null; // wasm not available — degrade gracefully
  }
  if (!cv || typeof (cv as unknown as { matFromArray?: unknown }).matFromArray !== "function") {
    return null;
  }

  // Convert sharp's raw output to a known channel count. sharp returns
  // interleaved pixels; opencv-wasm expects a Mat we construct from that.
  const channels = info.channels;
  const srcWidth = info.width;
  const srcHeight = info.height;

  // Build a working copy at reduced size for contour detection. We keep the
  // scale factor so we can map the detected quad back into full-res space.
  const scale = Math.min(1, WORK_MAX_DIM / Math.max(srcWidth, srcHeight));
  const workW = Math.max(1, Math.round(srcWidth * scale));
  const workH = Math.max(1, Math.round(srcHeight * scale));

  const smallRgb = await sharp(rgba, {
    raw: { width: srcWidth, height: srcHeight, channels: channels as 1 | 2 | 3 | 4 },
  })
    .resize(workW, workH, { fit: "fill" })
    .removeAlpha()
    .toColorspace("srgb")
    .raw()
    .toBuffer();

  // opencv-wasm uses emscripten-style Mats. matFromArray creates one from
  // a typed array; the CV_8UC3 constant expects 3-channel 8-bit data.
  const mats: Array<{ delete: () => void } | null> = [];
  const track = <T extends { delete: () => void } | null>(m: T): T => {
    if (m) mats.push(m);
    return m;
  };

  try {
    const srcMat = track(
      (cv as unknown as {
        matFromArray(rows: number, cols: number, type: number, data: Uint8Array): CvMat;
      }).matFromArray(workH, workW, (cv as unknown as { CV_8UC3: number }).CV_8UC3, new Uint8Array(smallRgb)),
    )!;
    const gray = track(new (cv as unknown as { Mat: new () => CvMat }).Mat())!;
    const blurred = track(new (cv as unknown as { Mat: new () => CvMat }).Mat())!;
    const edges = track(new (cv as unknown as { Mat: new () => CvMat }).Mat())!;
    const hierarchy = track(new (cv as unknown as { Mat: new () => CvMat }).Mat())!;
    const contours = track(new (cv as unknown as { MatVector: new () => CvMatVector }).MatVector())!;

    const cvAny = cv as unknown as {
      cvtColor(a: CvMat, b: CvMat, code: number): void;
      GaussianBlur(a: CvMat, b: CvMat, ksize: { width: number; height: number }, sigma: number): void;
      Canny(a: CvMat, b: CvMat, t1: number, t2: number): void;
      findContours(a: CvMat, b: CvMatVector, c: CvMat, mode: number, method: number): void;
      arcLength(curve: CvMat, closed: boolean): number;
      approxPolyDP(curve: CvMat, approx: CvMat, epsilon: number, closed: boolean): void;
      contourArea(curve: CvMat, oriented?: boolean): number;
      COLOR_RGB2GRAY: number;
      RETR_EXTERNAL: number;
      CHAIN_APPROX_SIMPLE: number;
      Size: new (w: number, h: number) => { width: number; height: number };
      Mat: new () => CvMat;
      matFromArray(rows: number, cols: number, type: number, data: ArrayLike<number>): CvMat;
      getPerspectiveTransform(src: CvMat, dst: CvMat): CvMat;
      warpPerspective(
        src: CvMat,
        dst: CvMat,
        M: CvMat,
        dsize: { width: number; height: number },
      ): void;
      CV_32FC2: number;
      CV_8UC3: number;
      CV_8UC1: number;
    };

    cvAny.cvtColor(srcMat, gray, cvAny.COLOR_RGB2GRAY);
    cvAny.GaussianBlur(gray, blurred, new cvAny.Size(5, 5), 0);
    cvAny.Canny(blurred, edges, 75, 200);
    cvAny.findContours(edges, contours, hierarchy, cvAny.RETR_EXTERNAL, cvAny.CHAIN_APPROX_SIMPLE);

    let bestQuad: Array<{ x: number; y: number }> | null = null;
    let bestArea = 0;
    const frameArea = workW * workH;

    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i);
      const peri = cvAny.arcLength(c, true);
      const approx = new cvAny.Mat();
      try {
        cvAny.approxPolyDP(c, approx, 0.02 * peri, true);
        if (approx.rows === 4) {
          const area = Math.abs(cvAny.contourArea(approx));
          if (area > bestArea && area / frameArea >= MIN_QUAD_AREA_RATIO) {
            const pts: Array<{ x: number; y: number }> = [];
            for (let k = 0; k < 4; k++) {
              pts.push({ x: approx.data32S[k * 2], y: approx.data32S[k * 2 + 1] });
            }
            bestQuad = pts;
            bestArea = area;
          }
        }
      } finally {
        approx.delete();
      }
    }

    if (!bestQuad) return null;

    // Map quad from work-space back to full-res source coordinates, then
    // order the four corners (tl, tr, br, bl) and compute the output size
    // as the longest opposite edges.
    const fullQuad = bestQuad.map((p) => ({ x: p.x / scale, y: p.y / scale }));
    const ordered = orderQuad(fullQuad);
    const widthA = dist(ordered.br, ordered.bl);
    const widthB = dist(ordered.tr, ordered.tl);
    const heightA = dist(ordered.tr, ordered.br);
    const heightB = dist(ordered.tl, ordered.bl);
    const outW = Math.max(1, Math.round(Math.max(widthA, widthB)));
    const outH = Math.max(1, Math.round(Math.max(heightA, heightB)));

    // Build the full-res source Mat for the actual warp.
    const srcFullRgb = await sharp(rgba, {
      raw: { width: srcWidth, height: srcHeight, channels: channels as 1 | 2 | 3 | 4 },
    })
      .removeAlpha()
      .toColorspace("srgb")
      .raw()
      .toBuffer();

    const srcFullMat = track(
      cvAny.matFromArray(srcHeight, srcWidth, cvAny.CV_8UC3, new Uint8Array(srcFullRgb)),
    )!;
    const srcPts = track(
      cvAny.matFromArray(4, 1, cvAny.CV_32FC2, [
        ordered.tl.x, ordered.tl.y,
        ordered.tr.x, ordered.tr.y,
        ordered.br.x, ordered.br.y,
        ordered.bl.x, ordered.bl.y,
      ]),
    )!;
    const dstPts = track(
      cvAny.matFromArray(4, 1, cvAny.CV_32FC2, [
        0, 0,
        outW - 1, 0,
        outW - 1, outH - 1,
        0, outH - 1,
      ]),
    )!;
    const M = track(cvAny.getPerspectiveTransform(srcPts, dstPts))!;
    const warped = track(new cvAny.Mat())!;
    cvAny.warpPerspective(srcFullMat, warped, M, new cvAny.Size(outW, outH));

    return {
      data: Buffer.from(warped.data),
      width: outW,
      height: outH,
      channels: 3,
    };
  } finally {
    for (const m of mats) m?.delete();
  }
}

// Force a fresh ArrayBuffer backing so the returned Uint8Array matches the
// strict `Uint8Array<ArrayBuffer>` type the route uses (Buffer's backing can
// widen to ArrayBufferLike / SharedArrayBuffer).
function toArrayBufferU8(src: Buffer): Uint8Array<ArrayBuffer> {
  const ab = new ArrayBuffer(src.byteLength);
  const u8 = new Uint8Array(ab);
  u8.set(src);
  return u8;
}

type RawOpts = { width: number; height: number; channels: 1 | 2 | 3 | 4 };

// Enhance + encode to JPEG; if over TARGET_MAX_BYTES, step quality down from
// 85 to MIN_JPEG_QUALITY, then if still over cap, scale the long edge down in
// 15% steps until we fit (never below MIN_LONG_EDGE). Returns the smallest
// buffer produced — if even the floor version is over cap, return it anyway
// so the vision step still has something to read.
async function encodeUnderCap(
  rawData: Buffer,
  rawOpts: RawOpts,
  srcW: number,
  srcH: number,
): Promise<Buffer> {
  const longEdge = Math.max(srcW, srcH);
  let currentLong = longEdge;
  let best: Buffer | null = null;

  while (currentLong >= MIN_LONG_EDGE || best == null) {
    for (let q = 85; q >= MIN_JPEG_QUALITY; q -= 10) {
      const pipeline = sharp(rawData, { raw: rawOpts }).normalize().linear(1.05, -3).sharpen();
      if (currentLong < longEdge) {
        const scale = currentLong / longEdge;
        pipeline.resize({
          width: Math.max(1, Math.round(srcW * scale)),
          height: Math.max(1, Math.round(srcH * scale)),
          fit: "fill",
        });
      }
      const buf = await pipeline.jpeg({ quality: q, mozjpeg: true }).toBuffer();
      if (buf.byteLength <= TARGET_MAX_BYTES) return buf;
      best = buf;
    }
    if (currentLong <= MIN_LONG_EDGE) break;
    currentLong = Math.max(MIN_LONG_EDGE, Math.round(currentLong * 0.85));
  }
  // Floor reached and still over cap — return the smallest we have.
  return best!;
}

function copyToOwnBuffer(src: Uint8Array): Uint8Array<ArrayBuffer> {
  const ab = new ArrayBuffer(src.byteLength);
  const u8 = new Uint8Array(ab);
  u8.set(src);
  return u8;
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function orderQuad(pts: Array<{ x: number; y: number }>): {
  tl: { x: number; y: number };
  tr: { x: number; y: number };
  br: { x: number; y: number };
  bl: { x: number; y: number };
} {
  // Sort by sum (tl smallest, br largest) and diff (tr smallest, bl largest).
  const bySum = [...pts].sort((a, b) => a.x + a.y - (b.x + b.y));
  const byDiff = [...pts].sort((a, b) => a.y - a.x - (b.y - b.x));
  return { tl: bySum[0], br: bySum[3], tr: byDiff[0], bl: byDiff[3] };
}
