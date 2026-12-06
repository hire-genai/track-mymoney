// IMPORTANT: this import must run before any code path can load `unpdf` so
// `globalThis.Iterator` exists on Node 20 before pdfjs's module-top-level
// `Iterator.prototype` reference evaluates. The shim auto-installs on import.
import { installIteratorShim } from "@/lib/import/iterator-shim";
import { NextResponse } from "next/server";

// Run again at module-eval time in case Next cached the module before this
// line existed (dev-only concern; idempotent via the __tmmIteratorShim flag).
installIteratorShim();
import { getSessionUser } from "@/lib/auth";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { checkDocQuota, checkLlmBudget, PLAN_LIMITS, getUserPlan, MAX_PDF_BYTES, MAX_IMAGE_BYTES, type DocKind } from "@/lib/plans";
import { parseStatementText, parseCsvText, type ParsedTransaction } from "@/lib/import/parser";
import { aiCategorize } from "@/lib/import/ai-categorize";
import { validateBankStatement, aiExtractTransactions } from "@/lib/import/ai-extract";
import { aiExtractReceiptCsv } from "@/lib/import/ai-receipt";
import { preprocessReceiptImage } from "@/lib/import/image-preprocess";
import { categorize as keywordCategorize } from "@/lib/import/categorize";
import { INCOME_SUBS } from "@/lib/finance-data";

const INCOME_SET = new Set<string>(INCOME_SUBS);
const DEBIT_HINT_RX = /\b(debit\s+card|withdrawal|purchase|\bpos\b|atm\s+cash|standing\s+instruction|fast\s+payment|bill\s+payment|utility|recharge)\b/i;
const SALARY_RX = /\b(salary|sal\s*cr|sal\s*credit|payroll|wages)\b/i;

function reqId(): string {
  const n = Math.floor(performance.now() * 1000).toString(36);
  const r = Math.floor((performance.now() * 7919) % 1e9).toString(36);
  return `imp_${n}_${r}`;
}

export async function POST(request: Request) {
  const id = reqId();
  const t0 = performance.now();
  const debug: string[] = [`[route] ${id} start`];

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Unauthorized", code: "UNAUTHORIZED", reqId: id },
      { status: 401 },
    );
  }

  // Rate limit: LLM-backed parsing is the costliest path. Per-user AND per-IP
  // ceilings catch both logged-in abuse and shared-IP botnets.
  const ip = clientIp(request);
  const userLimit = await checkRateLimit(`parse:user:${user.id}`, 10, 60);
  if (!userLimit.ok) return rateLimitedResponse(userLimit);
  const ipLimit = await checkRateLimit(`parse:ip:${ip}`, 20, 60);
  if (!ipLimit.ok) return rateLimitedResponse(ipLimit);

  let form: FormData;
  try {
    form = await request.formData();
  } catch (e) {
    return NextResponse.json(
      { error: "Expected multipart/form-data", code: "BAD_FORM", detail: (e as Error).message, reqId: id },
      { status: 400 },
    );
  }

  const file = form.get("file");
  const person = String(form.get("person") ?? "");
  const kindRaw = String(form.get("kind") ?? "statement");
  const kind: DocKind = kindRaw === "receipt" ? "receipt" : "statement";
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Missing file", code: "NO_FILE", reqId: id },
      { status: 400 },
    );
  }
  if (person !== "A" && person !== "B") {
    return NextResponse.json(
      { error: "Invalid person", code: "BAD_PERSON", reqId: id },
      { status: 400 },
    );
  }

  // Per-plan file-size cap. CSV/XLSX statements use the plan cap (~10 MB); PDFs
  // and receipt images are capped at 250 KB regardless of plan — the OCR / LLM
  // pipeline falls apart on high-res scans and they blow the $ budget per call.
  const plan = await getUserPlan(user.id);
  const planLimits = PLAN_LIMITS[plan.plan];
  const nameLower = (file.name || "").toLowerCase();
  const mimeLower = (file.type || "").toLowerCase();
  const isPdfForSize = nameLower.endsWith(".pdf") || mimeLower === "application/pdf";
  const isImageForSize =
    mimeLower.startsWith("image/") ||
    /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(nameLower);
  let maxBytes: number;
  let maxLabel: string;
  if (isPdfForSize) {
    maxBytes = MAX_PDF_BYTES;
    maxLabel = `${Math.round(MAX_PDF_BYTES / 1024)} KB (PDF)`;
  } else if (isImageForSize) {
    maxBytes = MAX_IMAGE_BYTES;
    maxLabel = `${Math.round(MAX_IMAGE_BYTES / 1024)} KB (image)`;
  } else {
    maxBytes = kind === "receipt" ? planLimits.maxReceiptBytes : planLimits.maxStatementBytes;
    const mb = Math.round(maxBytes / (1024 * 1024));
    maxLabel = `${mb} MB`;
  }
  if (file.size > maxBytes) {
    const actualKb = Math.round(file.size / 1024);
    return NextResponse.json(
      {
        error: `File too large — ${actualKb} KB exceeds the ${maxLabel} limit. Please upload a smaller file.`,
        code: "TOO_LARGE",
        maxBytes,
        actualBytes: file.size,
        detail: isPdfForSize
          ? "Try flattening the PDF, lowering the scan DPI, or splitting into pages."
          : isImageForSize
            ? "Take a lower-resolution photo of the receipt, or compress the image before uploading."
            : "Please upload a smaller file.",
        reqId: id,
      },
      { status: 413 },
    );
  }

  // Per-user document quota enforcement for the detected kind.
  const docQuota = await checkDocQuota(user.id, kind);
  if (!docQuota.ok) {
    return NextResponse.json(
      {
        error: "Quota exceeded",
        code: "QUOTA_EXCEEDED",
        kind: docQuota.kind === "receipt" ? "receipts" : "statements",
        used: docQuota.used,
        limit: docQuota.limit,
        resetsAt: docQuota.resetsAt,
        plan: docQuota.plan,
        detail: `You've used ${docQuota.used} of ${docQuota.limit} ${docQuota.kind === "receipt" ? "receipts" : "statements"} on your ${docQuota.plan} plan.`,
        reqId: id,
      },
      { status: 402 },
    );
  }

  // Per-user LLM $ budget enforcement — protects against pathological statements
  // or image receipts that would otherwise blow past the per-user $ cap.
  const llmBudget = await checkLlmBudget(user.id);
  if (!llmBudget.ok) {
    return NextResponse.json(
      {
        error: "LLM budget exhausted",
        code: "QUOTA_EXCEEDED",
        kind: "llm_budget",
        used: llmBudget.usedUsd,
        limit: llmBudget.limitUsd,
        resetsAt: llmBudget.resetsAt,
        plan: llmBudget.plan,
        detail: `AI parsing has reached your monthly $ cap ($${(llmBudget.limitUsd ?? 0).toFixed(2)}). Resets soon or upgrade to a higher plan.`,
        reqId: id,
      },
      { status: 402 },
    );
  }

  const name = file.name || "upload";
  const mime = file.type || "application/octet-stream";
  const lowerName = name.toLowerCase();
  const isPdf = lowerName.endsWith(".pdf") || mime === "application/pdf";
  const isImage = mime.startsWith("image/") ||
    /\.(jpe?g|png|webp|heic|heif)$/i.test(lowerName);

  // Receipt + image/PDF: ask the vision model to return a MULTI-ROW CSV using
  // the same receipt→CSV prompt the wizard shows the user. The CSV then flows
  // through the regular CSV parser below, so one receipt with 10 line items
  // becomes 10 transactions instead of a single grand-total row.
  let visionCsvText: string | null = null;
  if (kind === "receipt" && (isImage || isPdf)) {
    let buf = new Uint8Array(await file.arrayBuffer());
    let visionMime = mime || "image/jpeg";
    // Deterministic local pre-processing for image receipts: auto-crop,
    // deskew (if a quad is found), normalize, sharpen. PDFs skip this — the
    // vision model handles them directly. Never fails the upload.
    if (isImage) {
      try {
        const pre = await preprocessReceiptImage(buf, visionMime);
        buf = pre.buf;
        visionMime = pre.mime;
        debug.push(
          `[route] preprocess decode=${Math.round(pre.stages.decodeMs)}ms warp=${Math.round(pre.stages.warpMs)}ms enhance=${Math.round(pre.stages.enhanceMs)}ms warped=${pre.stages.warped} outBytes=${buf.byteLength}`,
        );
      } catch (e) {
        debug.push(`[route] preprocess failed (continuing with original): ${(e as Error).message}`);
      }
    }
    visionCsvText = await aiExtractReceiptCsv(buf, visionMime, user.id);
    if (!visionCsvText) {
      return NextResponse.json(
        {
          error: "Couldn't read the receipt",
          code: "RECEIPT_UNREADABLE",
          detail: "We couldn't read any line items from this image. Try a clearer photo in good light, or use the 'Convert receipt → CSV' prompt on Step 2 to turn the receipt into a CSV first and upload that.",
          reqId: id,
        },
        { status: 400 },
      );
    }
    debug.push(`[route] receipt vision → ${visionCsvText.split(/\r?\n/).length - 1} CSV rows extracted`);
  }

  const isCsv = lowerName.endsWith(".csv") || mime === "text/csv";
  const isTxt = lowerName.endsWith(".txt") || mime === "text/plain";
  const isXlsx =
    lowerName.endsWith(".xlsx") ||
    lowerName.endsWith(".xls") ||
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mime === "application/vnd.ms-excel";

  debug.push(`[route] file=${name} size=${file.size} mime=${mime} isPdf=${isPdf} isCsv=${isCsv} isTxt=${isTxt}`);
  console.log(`[import/parse] ${id} file=${name} size=${file.size} mime=${mime}`);

  let text = "";
  let totalPages: number | undefined;

  try {
    if (visionCsvText != null) {
      text = visionCsvText;
      debug.push(`[route] using vision-extracted CSV, chars=${text.length}`);
    } else if (isPdf) {
      const buf = new Uint8Array(await file.arrayBuffer());
      debug.push(`[route] read ${buf.byteLength} bytes for PDF`);
      installIteratorShim(); // insurance — pdfjs top-level code runs on this import
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(buf);
      const extracted = await extractText(pdf, { mergePages: true });
      text = extracted.text;
      totalPages = extracted.totalPages;
      debug.push(`[route] pdf pages=${totalPages}, text chars=${text.length}`);
    } else if (isXlsx) {
      const buf = Buffer.from(await file.arrayBuffer());
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
      const rows: string[] = [];
      wb.eachSheet((sheet) => {
        sheet.eachRow((row) => {
          const cells: string[] = [];
          row.eachCell({ includeEmpty: true }, (cell) => {
            const v = cell.value;
            if (v == null) { cells.push(""); return; }
            if (typeof v === "object" && v instanceof Date) { cells.push(v.toISOString().slice(0, 10)); return; }
            if (typeof v === "object" && "text" in (v as unknown as Record<string, unknown>)) {
              cells.push(String((v as unknown as { text: unknown }).text ?? ""));
              return;
            }
            cells.push(String(v));
          });
          rows.push(cells.join(","));
        });
      });
      text = rows.join("\n");
      debug.push(`[route] xlsx rows=${rows.length}, text chars=${text.length}`);
    } else if (isCsv || isTxt) {
      text = await file.text();
      debug.push(`[route] read ${text.length} chars from ${isCsv ? "CSV" : "TXT"}`);
    } else {
      try {
        text = await file.text();
        debug.push(`[route] unknown type, read ${text.length} chars as text`);
      } catch {
        return NextResponse.json(
          { error: "Unsupported file type", code: "BAD_TYPE", detail: mime, reqId: id },
          { status: 400 },
        );
      }
    }
  } catch (e) {
    console.error(`[import/parse] ${id} extraction failed`, (e as Error).message);
    return NextResponse.json(
      { error: "Failed to read file", code: "EXTRACT_FAIL", detail: (e as Error).message, reqId: id },
      { status: 500 },
    );
  }

  const tExtract = performance.now();
  console.log(`[import/parse] ${id} 📄 extracted PDF text in ${(tExtract - t0).toFixed(0)}ms (chars=${text.length}, pages=${totalPages ?? "n/a"})`);
  debug.push(`[route] extracted in ${(tExtract - t0).toFixed(0)}ms`);

  // Receipt vision CSVs can legitimately be short (a café receipt with 2
  // items is ~90 chars) — skip the statement "too short" guard for them.
  if (visionCsvText == null && text.trim().length < 80) {
    return NextResponse.json(
      {
        error: "This file doesn't look like a bank statement",
        code: "DOC_NOT_STATEMENT",
        detail: "Could not extract any readable text. Scanned/image-only PDFs need OCR. Please upload a text-based bank statement PDF or CSV.",
        reqId: id,
      },
      { status: 400 },
    );
  }

  // Content-sniff: the file may be CSV even if the extension/mime says .txt
  // (e.g. "save as .csv" skipped, or a chat-UI download named the file .txt).
  // Scan the first ~40 lines for a header row that has `date` plus one of
  // description / debit / credit / amount — the same structural signal the
  // CSV parser itself uses.
  function looksLikeCsv(sample: string): boolean {
    const head = sample.split(/\r?\n/).slice(0, 40);
    for (const l of head) {
      if (!l.includes(",")) continue;
      const low = l.toLowerCase();
      const hasDate = /\bdate\b/.test(low);
      const hasOther = /\b(description|narration|particular|debit|credit|withdrawal|deposit|amount)\b/.test(low);
      if (hasDate && hasOther) return true;
    }
    return false;
  }
  const csvLike = isCsv || visionCsvText != null || (!isXlsx && !isPdf && looksLikeCsv(text));
  if (csvLike && !isCsv) {
    debug.push(`[route] content sniff: text file matches CSV header — treating as CSV`);
  }

  // Skip the LLM statement-validator for structured spreadsheet uploads (CSV
  // and XLSX). The CSV parser's own header detection is a stricter structural
  // check — if it finds a date column plus particulars/amount columns the file
  // IS a statement, and we should never let a flaky LLM validator block it.
  if (!(csvLike || isXlsx)) {
    const validation = await validateBankStatement(text, user.id);
    debug.push(`[route] validator ok=${validation.ok} reason="${validation.reason}"`);
    if (!validation.ok) {
      return NextResponse.json(
        {
          error: "This file doesn't look like a bank statement",
          code: "DOC_NOT_STATEMENT",
          detail: validation.reason,
          reqId: id,
        },
        { status: 400 },
      );
    }
  } else {
    debug.push(`[route] validator skipped for ${csvLike ? "CSV" : "XLSX"} (structural check only)`);
  }

  const result = csvLike || isXlsx ? parseCsvText(text) : parseStatementText(text);
  debug.push(...result.debug);

  const tParse = performance.now();
  console.log(`[import/parse] ${id} 🔍 regex parsed ${result.transactions.length} transactions in ${(tParse - tExtract).toFixed(0)}ms`);
  debug.push(`[route] parsed in ${(tParse - tExtract).toFixed(0)}ms`);
  debug.push(`[route] regex gave ${result.transactions.length} transactions`);

  const LOW_CONFIDENCE_RATIO = 0.4;
  const dateHitMatch = result.debug.join(" ").match(/date hits:\s*(\d+)/);
  const dateHits = dateHitMatch ? Number(dateHitMatch[1]) : result.transactions.length;
  const lowConfidence =
    result.transactions.length < 3 ||
    (dateHits > 5 && result.transactions.length / dateHits < LOW_CONFIDENCE_RATIO);

  // Always run the LLM extractor for PDF uploads — bank PDF layouts vary too
  // much for the regex to be reliable. Also retry for CSV/XLSX when the
  // structural parser got nothing.
  const needsRetry =
    lowConfidence ||
    isPdf ||
    ((csvLike || isXlsx) && result.transactions.length === 0);
  if (needsRetry) {
    debug.push(`[route] invoking LLM extractor (txns=${result.transactions.length}, dateHits=${dateHits}, isPdf=${isPdf})`);
    let aiTxns: Awaited<ReturnType<typeof aiExtractTransactions>> = [];
    const MAX_ATTEMPTS = (csvLike || isXlsx || isPdf) ? 3 : 1;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        aiTxns = await aiExtractTransactions(text, user.id);
        if (aiTxns.length > 0) break;
        debug.push(`[route] LLM extractor attempt ${attempt} returned 0 — ${attempt < MAX_ATTEMPTS ? "retrying" : "giving up"}`);
      } catch (err) {
        debug.push(`[route] LLM extractor attempt ${attempt} threw: ${(err as Error).message}`);
      }
      if (attempt < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, 500 * attempt));
    }
    debug.push(`[route] LLM extractor returned ${aiTxns.length} transactions`);
    if (aiTxns.length > result.transactions.length) {
      const promoted: ParsedTransaction[] = aiTxns.map((t) => {
        const [, mm, dd] = t.isoDate.split("-");
        return {
          isoDate: t.isoDate,
          date: `${dd}-${mm}`,
          particulars: t.particulars,
          amount: t.amount,
          type: t.type,
          category: keywordCategorize(t.particulars, t.type),
        };
      });
      result.transactions.splice(0, result.transactions.length, ...promoted);
      debug.push(`[route] promoted LLM extraction over regex`);
    }
  }

  // Known spending merchants — credits here are almost always parser errors
  // (balance-delta picked the wrong direction for this row). Force to debit so
  // these never leak into the Income group as "Other income".
  const SPEND_MERCHANT_RX = /\b(flipkart|meesho|amazon(?!\s+pay\s+credit)|myntra|ajio|zomato|swiggy|foodpanda|uber|ola|rapido|zepto|blinkit|instamart|dmart|bigbasket|jiomart|netflix|spotify|hotstar|apple\.com|googleplay|google\s+play|starbucks|mcdonald|burgerking|subway|kopitiam|toast\s+box|irctc|makemytrip|goibibo|ixigo|booking\.com|lazypay|simpl|slice|cred\s+cc)\b/i;
  let flippedCredits = 0;
  for (const tx of result.transactions) {
    if (tx.type === "credit" && SPEND_MERCHANT_RX.test(tx.particulars)) {
      tx.type = "debit";
      flippedCredits++;
    }
  }
  if (flippedCredits > 0) debug.push(`[route] merchant guard flipped ${flippedCredits} credit→debit`);

  // Dedupe identical rows — some statements repeat the same line across pages,
  // and the merged-line scan can occasionally emit duplicates.
  const seenKeys = new Set<string>();
  const uniqueTxns: typeof result.transactions = [];
  for (const tx of result.transactions) {
    const key = `${tx.isoDate}|${tx.type}|${tx.amount.toFixed(2)}|${tx.particulars.trim().toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueTxns.push(tx);
  }
  const dupes = result.transactions.length - uniqueTxns.length;
  if (dupes > 0) {
    debug.push(`[route] removed ${dupes} duplicate transaction row(s)`);
    result.transactions.splice(0, result.transactions.length, ...uniqueTxns);
  }

  if (result.transactions.length === 0) {
    return NextResponse.json(
      {
        error: "No transactions could be extracted",
        code: "NO_TRANSACTIONS",
        detail: (csvLike || isXlsx)
          ? "We read the file but could not identify a Date column plus Debit/Credit (or Amount) columns. Make sure the CSV has a header row with 'Date', 'Particulars'/'Narration', and 'Withdrawals'/'Deposits' (or 'Amount')."
          : isPdf
          ? "We extracted text from the PDF but could not find transaction rows. Scanned/image-only PDFs need OCR — please upload a text-based bank PDF, or export the statement as CSV."
          : "The file is readable but we could not find any transaction rows. Please upload a bank or credit-card statement (PDF/CSV/TXT).",
        reqId: id,
      },
      { status: 400 },
    );
  }

  // Preserve categories the CSV already carried (set by the AI conversion
  // prompt). Only run the backend categorizer on rows whose category is empty
  // or the generic fallback.
  const GENERIC_CATS = new Set(["Miscellaneous", "Other needs", "Other wants", "Other income", ""]);
  const needsCatIdx: number[] = [];
  for (let i = 0; i < result.transactions.length; i++) {
    const c = result.transactions[i].category;
    if (!c || GENERIC_CATS.has(c)) needsCatIdx.push(i);
  }
  const aiInput = needsCatIdx.map((i) => ({
    isoDate: result.transactions[i].isoDate,
    particulars: result.transactions[i].particulars,
    amount: result.transactions[i].amount,
    type: result.transactions[i].type,
  }));
  const aiResultsRaw = aiInput.length > 0 ? await aiCategorize(aiInput, debug, user.id) : [];
  const aiResults: typeof aiResultsRaw = new Array(result.transactions.length);
  needsCatIdx.forEach((origIdx, k) => { aiResults[origIdx] = aiResultsRaw[k]; });
  debug.push(`[route] kept ${result.transactions.length - needsCatIdx.length} CSV-provided categories, re-categorizing ${needsCatIdx.length}`);
  let aiRows = 0;
  let fallbackRows = 0;
  let coerced = 0;
  for (let i = 0; i < result.transactions.length; i++) {
    const r = aiResults[i];
    if (!r) continue;
    const tx = result.transactions[i];
    let cat = r.category;
    if (tx.type === "credit") {
      // Credit rows must land in an income sub. If the AI picked a spending
      // category, fall back to the keyword rules (which only emit income
      // subs for credit rows).
      if (!INCOME_SET.has(cat)) {
        cat = keywordCategorize(tx.particulars, "credit");
        coerced++;
      }
    } else if (INCOME_SET.has(cat)) {
      cat = keywordCategorize(tx.particulars, "debit");
      if (INCOME_SET.has(cat)) cat = "Miscellaneous";
      coerced++;
    }
    tx.category = cat;
    if (r.fallback) fallbackRows++;
    else aiRows++;
  }
  debug.push(`[route] type↔category coercions: ${coerced}`);

  const tAi = performance.now();
  console.log(
    `[import/parse] ${id} 🏁 categorized in ${(tAi - tParse).toFixed(0)}ms (${aiRows} via Nemotron, ${fallbackRows} via keyword fallback), grand total ${(tAi - t0).toFixed(0)}ms for ${result.transactions.length} txns`,
  );
  debug.push(`[route] categorized in ${(tAi - tParse).toFixed(0)}ms (${aiRows} via Nemotron, ${fallbackRows} via keyword fallback)`);
  debug.push(`[route] total ${(tAi - t0).toFixed(0)}ms, ${result.transactions.length} transactions`);

  for (const d of debug) console.log(`[import/parse] ${id} ${d}`);

  return NextResponse.json({
    ok: true,
    reqId: id,
    person,
    filename: name,
    mime,
    totalPages,
    transactions: result.transactions,
    unparsed: result.unparsed,
    warnings: result.warnings,
    debug,
    counts: {
      total: result.transactions.length,
      credit: result.transactions.filter((t) => t.type === "credit").length,
      debit: result.transactions.filter((t) => t.type === "debit").length,
      aiCategorized: aiRows,
      keywordFallback: fallbackRows,
    },
    timings: {
      extractMs: Math.round(tExtract - t0),
      parseMs: Math.round(tParse - tExtract),
      aiMs: Math.round(tAi - tParse),
      totalMs: Math.round(tAi - t0),
    },
  });
}
