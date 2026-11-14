// IMPORTANT: this import must run before any code path can load `unpdf` so
// `globalThis.Iterator` exists on Node 20 before pdfjs's module-top-level
// `Iterator.prototype` reference evaluates. The shim auto-installs on import.
import { installIteratorShim } from "@/lib/import/iterator-shim";
import { NextResponse } from "next/server";

// Run again at module-eval time in case Next cached the module before this
// line existed (dev-only concern; idempotent via the __tmmIteratorShim flag).
installIteratorShim();
import { getSessionUser } from "@/lib/auth";
import { parseStatementText, parseCsvText, type ParsedTransaction } from "@/lib/import/parser";
import { aiCategorize } from "@/lib/import/ai-categorize";
import { validateBankStatement, aiExtractTransactions } from "@/lib/import/ai-extract";
import { categorize as keywordCategorize } from "@/lib/import/categorize";
import { INCOME_SUBS } from "@/lib/finance-data";

const INCOME_SET = new Set<string>(INCOME_SUBS);
const DEBIT_HINT_RX = /\b(debit\s+card|withdrawal|purchase|\bpos\b|atm\s+cash|standing\s+instruction|fast\s+payment|bill\s+payment|utility|recharge)\b/i;
const SALARY_RX = /\b(salary|sal\s*cr|sal\s*credit|payroll|wages)\b/i;

const MAX_BYTES = 10 * 1024 * 1024;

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

  if (lowConfidence) {
    debug.push(`[route] regex low-confidence (txns=${result.transactions.length}, dateHits=${dateHits}) — asking LLM to extract`);
    const aiTxns = await aiExtractTransactions(text);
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

  if (result.transactions.length === 0) {
    return NextResponse.json(
      {
        error: "No transactions could be extracted",
        code: "NO_TRANSACTIONS",
        detail: "The file is readable but we could not find any transaction rows. Please upload a bank or credit-card statement (PDF/CSV/TXT).",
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
      cat = "Net monthly income";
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
