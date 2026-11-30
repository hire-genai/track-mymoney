import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { preprocessReceiptImage } from "../src/lib/import/image-preprocess";

async function makeSolidPng(w: number, h: number, rgb: [number, number, number]): Promise<Uint8Array> {
  const out = await sharp({
    create: { width: w, height: h, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } },
  })
    .png()
    .toBuffer();
  return new Uint8Array(out);
}

// A roughly receipt-shaped white rectangle on a dark background. The contour
// detector should find the quad; even if it doesn't, enhancement must still
// produce a valid JPEG.
async function makeReceiptLikeJpeg(): Promise<Uint8Array> {
  const bg = await sharp({
    create: { width: 1000, height: 1200, channels: 3, background: { r: 20, g: 20, b: 20 } },
  })
    .png()
    .toBuffer();
  const paper = await sharp({
    create: { width: 600, height: 900, channels: 3, background: { r: 245, g: 245, b: 240 } },
  })
    .png()
    .toBuffer();
  const out = await sharp(bg)
    .composite([{ input: paper, top: 150, left: 200 }])
    .jpeg({ quality: 85 })
    .toBuffer();
  return new Uint8Array(out);
}

test("preprocessReceiptImage returns a JPEG regardless of input type", async () => {
  const png = await makeSolidPng(200, 200, [200, 200, 200]);
  const out = await preprocessReceiptImage(png, "image/png");
  assert.equal(out.mime, "image/jpeg");
  // JPEG SOI marker
  assert.equal(out.buf[0], 0xff);
  assert.equal(out.buf[1], 0xd8);
});

test("preprocessReceiptImage does not throw on corrupt input", async () => {
  const garbage = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const out = await preprocessReceiptImage(garbage, "image/jpeg");
  // Must return something — either original bytes or a re-encoded buffer.
  assert.ok(out.buf.byteLength > 0);
  assert.equal(out.stages.warped, false);
});

test("preprocessReceiptImage reports stage timings", async () => {
  const png = await makeSolidPng(300, 400, [255, 255, 255]);
  const out = await preprocessReceiptImage(png, "image/png");
  assert.equal(typeof out.stages.decodeMs, "number");
  assert.equal(typeof out.stages.warpMs, "number");
  assert.equal(typeof out.stages.enhanceMs, "number");
  assert.equal(typeof out.stages.warped, "boolean");
});

test("preprocessReceiptImage downsizes a large image under 1000 KB", async () => {
  // High-entropy raw buffer that won't compress well, forcing the downsize
  // loop to kick in. Kept small enough to run in seconds.
  const w = 2400, h = 1800;
  const noise = Buffer.alloc(w * h * 3);
  for (let i = 0; i < noise.length; i++) noise[i] = (i * 37) & 0xff;
  const big = await sharp(noise, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 95 })
    .toBuffer();
  const out = await preprocessReceiptImage(new Uint8Array(big), "image/jpeg");
  assert.equal(out.mime, "image/jpeg");
  assert.ok(
    out.buf.byteLength <= 1000 * 1024,
    `expected ≤ 1000 KB, got ${Math.round(out.buf.byteLength / 1024)} KB`,
  );
});

test("preprocessReceiptImage handles a receipt-like composite without throwing", async () => {
  const jpeg = await makeReceiptLikeJpeg();
  const out = await preprocessReceiptImage(jpeg, "image/jpeg");
  assert.equal(out.mime, "image/jpeg");
  assert.ok(out.buf.byteLength > 0);
  // JPEG SOI
  assert.equal(out.buf[0], 0xff);
  assert.equal(out.buf[1], 0xd8);
});
