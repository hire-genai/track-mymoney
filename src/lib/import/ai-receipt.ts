import "server-only";
import { callClaudeWithImage } from "@/lib/ai/claude";
import { logLlmUsage } from "@/lib/ai/usage-log";
import { allowedCategories } from "./utils";

/**
 * Vision-based receipt extractor. Uses the same CSV-conversion prompt the
 * client exposes in the wizard, so a photo with 10 line items yields 10 CSV
 * rows — not one. Returns the raw CSV text (headers + rows), which the parse
 * route then feeds into the regular CSV parser just like a bank statement.
 * Returns null on any failure; caller decides how to surface that.
 */
export async function aiExtractReceiptCsv(
  imageBuffer: Uint8Array,
  mime: string,
  userId: number | null,
): Promise<string | null> {
  const allowed = allowedCategories().join(", ");
  const system =
    "You read a photo / scan / PDF of a retail receipt and return a CSV. " +
    "Use exactly these headers on the first line: date,description,category,debit,credit. " +
    "Emit ONE ROW per line item on the receipt (not a single grand-total row), unless items aren't itemised, in which case emit one row for the receipt total. " +
    "Rules: date = receipt date in DD-MMM-YYYY; description = the item or merchant name; " +
    `category MUST be exactly one of: ${allowed}. Use 'Other needs' if nothing fits for an expense and 'Other income' for refunds. ` +
    "debit = positive decimal for money spent, blank otherwise. credit = positive decimal for refunds, blank otherwise. Exactly one of debit / credit per row. " +
    "No currency symbols, no commas inside numbers. Skip tax-summary rows unless there's no itemisation. " +
    "Return ONLY the CSV. No prose, no code fences.";
  const b64 = Buffer.from(imageBuffer).toString("base64");
  const raw = await callClaudeWithImage(b64, mime, "Extract the receipt into CSV.", {
    system,
    maxTokens: 1200,
    timeoutMs: 55_000,
    onUsage: (u, model) => void logLlmUsage({ userId, feature: "import.receipt", model, usage: u }),
  });
  if (!raw) return null;
  // Strip accidental code fences the model may add despite the instruction.
  const cleaned = raw.replace(/^```(?:csv)?\s*|\s*```\s*$/g, "").trim();
  if (!cleaned) return null;
  const firstLine = cleaned.split(/\r?\n/)[0].toLowerCase();
  if (!firstLine.includes("date") || !(firstLine.includes("description") || firstLine.includes("particular"))) {
    return null;
  }
  return cleaned;
}
