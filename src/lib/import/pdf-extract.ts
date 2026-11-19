/**
 * Column-aware PDF text extraction.
 *
 * `unpdf`'s `extractText({ mergePages: true })` concatenates text items in
 * whatever order pdfjs emits, which jams adjacent columns together — e.g.
 * UCO Bank credit rows produce "8,753.95400.00" where 8,753.95 is the
 * Balance column and 400.00 is the Deposits column. That defeats the
 * downstream regex parser.
 *
 * This helper groups text items into rows by y-coordinate (origin bottom-left
 * in PDF coordinate space), sorts within each row by x-coordinate, and joins
 * the pieces with a single space when there is a visible x-gap. The result
 * keeps bank-statement rows left-to-right in column order so the parser can
 * treat amount/balance as separate tokens regardless of how the columns
 * happen to be positioned on the page.
 *
 * Also returns the plain `mergePages:true` text as a fallback for callers
 * that want the raw stream (e.g. the AI validator / extractor).
 */

import "./iterator-shim";

export interface PdfExtractResult {
  text: string;        // column-aware, line-per-row
  totalPages: number;
  rawText: string;     // original mergePages text (kept for diagnostics / AI)
}

export async function extractPdfColumnAware(buf: Uint8Array): Promise<PdfExtractResult> {
  const { extractTextItems, extractText, getDocumentProxy } = await import("unpdf");
  const doc = await getDocumentProxy(buf);

  const [{ items, totalPages }, merged] = await Promise.all([
    extractTextItems(doc),
    extractText(doc, { mergePages: true }),
  ]);

  const Y_TOL = 2;
  const lines: string[] = [];

  for (const pageItems of items) {
    if (!pageItems || pageItems.length === 0) continue;
    // Top-to-bottom: PDF y-origin is bottom-left, so higher y = higher on page.
    const sorted = [...pageItems].sort((a, b) => b.y - a.y);

    let row: typeof pageItems = [];
    let curY: number | null = null;

    const flush = () => {
      if (row.length === 0) return;
      const sortedRow = [...row].sort((a, b) => a.x - b.x);
      let out = "";
      let prevEnd = -Infinity;
      for (const it of sortedRow) {
        const s = it.str;
        if (!s) continue;
        const trimmed = s.replace(/\s+/g, " ").trim();
        if (!trimmed) continue;
        // Any horizontal gap between runs gets at least one space.
        if (out && it.x > prevEnd + 0.5) out += " ";
        out += trimmed;
        prevEnd = it.x + it.width;
      }
      out = out.replace(/\s+/g, " ").trim();
      if (out) lines.push(out);
      row = [];
    };

    for (const it of sorted) {
      if (curY === null) {
        row.push(it); curY = it.y;
      } else if (Math.abs(it.y - curY) <= Y_TOL) {
        row.push(it);
      } else {
        flush();
        row.push(it);
        curY = it.y;
      }
    }
    flush();
  }

  return { text: lines.join("\n"), totalPages, rawText: merged.text };
}
