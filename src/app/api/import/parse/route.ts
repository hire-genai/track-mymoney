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
import { parseStatementText, parseCsvText, type ParsedTransaction } from "@/lib/import/parser";
import { aiCategorize } from "@/lib/import/ai-categorize";
import { validateBankStatement, aiExtractTransactions } from "@/lib/import/ai-extract";
import { categorize as keywordCategorize } from "@/lib/import/categorize";
import { INCOME_SUBS } from "@/lib/finance-data";

const INCOME_SET = new Set<string>(INCOME_SUBS);
const DEBIT_HINT_RX = /\b(debit\s+card|withdrawal|purchase|\bpos\b|atm\s+cash|standing\s+instruction|fast\s+payment|bill\s+payment|utility|recharge)\b/i;
const SALARY_RX = /\b(salary|sal\s*cr|sal\s*credit|payroll|wages)\b/i;

const MAX_BYTES = 10 * 1024 * 1024;

// Feature flag: PDF uploads disabled by default. Set ENABLE_PDF_UPLOAD=true
// to re-enable (and mirror NEXT_PUBLIC_ENABLE_PDF_UPLOAD=true for the client).
function pdfUploadEnabled(): boolean {
  return process.env.ENABLE_PDF_UPLOAD === "true";
}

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
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "File too large (max 10 MB)", code: "TOO_LARGE", reqId: id },
      { status: 400 },
    );
  }

  const name = file.name || "upload";
  const mime = file.type || "application/octet-stream";
  const lowerName = name.toLowerCase();
  const isPdf = lowerName.endsWith(".pdf") || mime === "application/pdf";

  if (isPdf && !pdfUploadEnabled()) {
    return NextResponse.json(
      {
        error: "Only CSV statements are supported. Please upload a CSV.",
        code: "UNSUPPORTED_FORMAT",
        detail: "PDF uploads are not accepted. Most banks offer a CSV download in their statements page, or you can convert a PDF to CSV before uploading.",
        reqId: id,
      },
      { status: 415 },
    );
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
    if (isPdf) {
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

  if (text.trim().length < 80) {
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

  // Skip the LLM statement-validator for structured spreadsheet uploads (CSV
  // and XLSX). The CSV parser's own header detection is a stricter structural
  // check — if it finds a date column plus particulars/amount columns the file
  // IS a statement, and we should never let a flaky LLM validator block it.
  if (!(isCsv || isXlsx)) {
    const validation = await validateBankStatement(text);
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
    debug.push(`[route] validator skipped for ${isCsv ? "CSV" : "XLSX"} (structural check only)`);
  }

  const result = isCsv || isXlsx ? parseCsvText(text) : parseStatementText(text);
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
    ((isCsv || isXlsx) && result.transactions.length === 0);
  if (needsRetry) {
    debug.push(`[route] invoking LLM extractor (txns=${result.transactions.length}, dateHits=${dateHits}, isPdf=${isPdf})`);
    let aiTxns: Awaited<ReturnType<typeof aiExtractTransactions>> = [];
    const MAX_ATTEMPTS = (isCsv || isXlsx || isPdf) ? 3 : 1;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        aiTxns = await aiExtractTransactions(text);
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
        detail: (isCsv || isXlsx)
          ? "We read the file but could not identify a Date column plus Debit/Credit (or Amount) columns. Make sure the CSV has a header row with 'Date', 'Particulars'/'Narration', and 'Withdrawals'/'Deposits' (or 'Amount')."
          : isPdf
          ? "We extracted text from the PDF but could not find transaction rows. Scanned/image-only PDFs need OCR — please upload a text-based bank PDF, or export the statement as CSV."
          : "The file is readable but we could not find any transaction rows. Please upload a bank or credit-card statement (PDF/CSV/TXT).",
        reqId: id,
      },
      { status: 400 },
    );
  }

  const aiInput = result.transactions.map((t) => ({
    isoDate: t.isoDate,
    particulars: t.particulars,
    amount: t.amount,
    type: t.type,
  }));
  const aiResults = await aiCategorize(aiInput, debug);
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
