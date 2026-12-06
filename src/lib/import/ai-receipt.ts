import "server-only";
import { callClaudeWithImage } from "@/lib/ai/claude";
import { logLlmUsage } from "@/lib/ai/usage-log";
import { allowedCategories } from "./utils";

/**
 * Vision-based receipt extractor. Accepts any retail receipt (grocery, café,
 * restaurant, pharmacy, service) where item×price pairs are visible. The
 * model emits:
 *
 *   RECEIPT_DATE: DD-MMM-YYYY            ← single header line
 *   date,description,category,debit,credit  ← CSV header
 *   <rows>
 *
 * Café / restaurant receipts typically show the date once at the top; we
 * back-fill that single date onto every item row so the downstream CSV parser
 * sees a regular dated CSV. If the model cannot itemise, we fall back to one
 * row = merchant + grand total so RECEIPT_UNREADABLE only fires when the
 * image is truly illegible.
 *
 * Returns the CSV text (headers + rows) or null when nothing could be read.
 */
export async function aiExtractReceiptCsv(
  imageBuffer: Uint8Array,
  mime: string,
  userId: number | null,
): Promise<string | null> {
  const allowed = allowedCategories().join(", ");
  const system =
    "You read a photo / scan / PDF of a retail receipt (grocery, café, restaurant, pharmacy, retail, service — any genre). " +
    "First emit ONE line with the receipt's header/footer date in this exact format: RECEIPT_DATE: DD-MMM-YYYY. " +
    "If the receipt has no date at all, emit: RECEIPT_DATE: UNKNOWN. " +
    "Then emit a CSV with exactly these headers on the next line: date,description,category,debit,credit. " +
    "Emit ONE ROW per priced line item. Stamp every row with the receipt date (DD-MMM-YYYY); if some row has its own date, use that instead. " +
    "If there are no itemised rows (handwritten / blurry / only a total is legible), emit ONE row with the merchant name as description and the grand total as debit. " +
    `category MUST be exactly one of: ${allowed}. ` +
    "Pick sensibly by receipt genre: Food & dining for café / restaurant, Groceries for supermarkets, Medical for pharmacy, Shopping for retail, Transport for fuel/taxi, Other needs if nothing fits. Use Other income only for refund rows. " +
    "debit = positive decimal for money spent, blank otherwise. credit = positive decimal for refunds, blank otherwise. Exactly one of debit / credit per row. " +
    "If a non-trivial Tax or Tip line is present (not already included per-item), emit a dedicated row for each (description = 'Tax' or 'Tip', category = 'Other needs'). " +
    "Skip subtotals, grand totals, discount lines, and page/store headers. No currency symbols, no commas inside numbers. " +
    "Return ONLY the RECEIPT_DATE line followed by the CSV. No prose, no code fences.";
  const b64 = Buffer.from(imageBuffer).toString("base64");
  const raw = await callClaudeWithImage(b64, mime, "Extract the receipt into CSV.", {
    system,
    maxTokens: 1500,
    timeoutMs: 55_000,
    onUsage: (u, model) => void logLlmUsage({ userId, feature: "import.receipt", model, usage: u }),
  });
  if (!raw) return null;
  // Strip accidental code fences the model may add despite the instruction.
  const cleaned = raw.replace(/^```(?:csv)?\s*|\s*```\s*$/g, "").trim();
  if (!cleaned) return null;

  const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (lines.length === 0) return null;

  // Pull the RECEIPT_DATE marker (optional — model may skip it).
  let receiptDate: string | null = null;
  let startIdx = 0;
  const marker = /^RECEIPT_DATE:\s*(.+)$/i.exec(lines[0]);
  if (marker) {
    const val = marker[1].trim();
    if (val && !/^unknown$/i.test(val)) receiptDate = val;
    startIdx = 1;
  }

  if (startIdx >= lines.length) return null;

  // Validate header.
  const header = lines[startIdx].toLowerCase();
  if (!header.includes("description") && !header.includes("particular")) return null;
  const hasDateCol = /\bdate\b/.test(header);

  const bodyLines = lines.slice(startIdx + 1);
  if (bodyLines.length === 0) return null;

  // Back-fill missing dates with the receipt header date.
  const fallbackDate = receiptDate ?? todayDdMmmYyyy();
  const outLines: string[] = [lines[startIdx]];
  // When header has no `date` column, prepend one so the downstream CSV parser
  // gets a uniform shape. We'll inject the fallback date onto every row.
  if (!hasDateCol) {
    outLines[0] = "date," + lines[startIdx];
  }
  let kept = 0;
  for (const row of bodyLines) {
    if (!row.includes(",")) continue;
    let out = row;
    if (!hasDateCol) {
      out = `${fallbackDate},${row}`;
    } else {
      // Row has a date column — if the first cell is empty, fill it.
      const firstComma = row.indexOf(",");
      if (firstComma >= 0 && row.slice(0, firstComma).trim() === "") {
        out = `${fallbackDate}${row}`;
      }
    }
    outLines.push(out);
    kept++;
  }
  if (kept === 0) return null;
  return outLines.join("\n");
}

function todayDdMmmYyyy(): string {
  const now = new Date();
  const d = String(now.getUTCDate()).padStart(2, "0");
  const names = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const m = names[now.getUTCMonth()];
  const y = now.getUTCFullYear();
  return `${d}-${m}-${y}`;
}
