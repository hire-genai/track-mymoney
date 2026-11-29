import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { loadUserData } from "@/lib/user-data";
import { callClaude, claudeConfigured } from "@/lib/ai/claude";
import { requireFeature } from "@/lib/plans";
import type { Transaction } from "@/lib/types";

interface IncomingMsg {
  role: "user" | "assistant";
  content: string;
}

function summarize(txns: Record<"A" | "B", Record<string, Transaction[]>>): string {
  const lines: string[] = [];
  for (const person of ["A", "B"] as const) {
    const months = txns[person];
    const monthKeys = Object.keys(months).sort();
    if (monthKeys.length === 0) continue;
    lines.push(`Person ${person}:`);
    for (const m of monthKeys) {
      const list = months[m];
      let credit = 0, debit = 0;
      const byCat: Record<string, number> = {};
      for (const t of list) {
        if (t.type === "credit") credit += t.amount;
        else debit += t.amount;
        byCat[t.category] = (byCat[t.category] ?? 0) + (t.type === "debit" ? t.amount : 0);
      }
      const top = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 5);
      lines.push(`  ${m}: ${list.length} txns, credit=${credit.toFixed(2)}, debit=${debit.toFixed(2)}`);
      for (const [cat, amt] of top) lines.push(`    - ${cat}: ${amt.toFixed(2)}`);
    }
  }
  return lines.join("\n") || "(no transactions yet)";
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  const gate = await requireFeature(user.id, "aiAdviser");
  if (!gate.ok) {
    return NextResponse.json(
      {
        error: "AI Adviser requires Pro Annual",
        code: "FEATURE_LOCKED",
        detail: "Chat with your money is included in Pro Annual. Upgrade from your profile to unlock it.",
        feature: "aiAdviser",
        plan: gate.plan,
        required: gate.required,
      },
      { status: 402 },
    );
  }

  if (!claudeConfigured()) {
    const firstName = (user.name ?? "").trim().split(/\s+/)[0] || "there";
    const fallback =
      `Hi ${firstName}, I'm AI Adviser. You can chat with me about your uploaded account transactions — spending by category, income, trends, budget vs. actual, and more.\n\n` +
      "I'm having a temporary issue connecting to the AI service right now, so I can't answer live questions. In the meantime you can still explore your Months, Buckets and Plan & Insight tabs for a full breakdown. Please try again in a little while.";
    return NextResponse.json({ ok: true, reply: fallback });
  }

  let body: { messages?: IncomingMsg[] } = {};
  try { body = await request.json(); } catch { /* empty */ }
  const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
  if (messages.length === 0) {
    return NextResponse.json({ error: "No message", code: "NO_MESSAGE" }, { status: 400 });
  }

  const data = await loadUserData(user.id);
  const summary = summarize(data.txns);

  const system =
    "You are 'My Adviser', a concise assistant inside the Track-MyMoney app. " +
    "SCOPE — STRICT: You answer ONLY questions about the user's own account transactions summarized below (spending, income, categories, merchants, months, trends, budget vs. actual). " +
    "If the user asks about anything outside this scope — investments, stock tips, loan advice, tax filing, crypto, generic financial advice, product recommendations, politics, or any non-transaction topic — politely refuse in one sentence and remind them you only cover their uploaded account transactions. " +
    "Do not speculate or use outside knowledge. If the summary doesn't contain the answer, say so plainly. " +
    "Never invent transactions, merchants, or amounts. Use the exact numbers from the summary. " +
    "Reply in plain text, under 6 short lines, no markdown headers, no bullet sprawl.\n\n" +
    "USER ACCOUNT TRANSACTION SUMMARY:\n" + summary;

  // Flatten chat history into one user message. Claude's native /v1/messages
  // supports multi-turn, but keeping this flat matches the existing wire format
  // and avoids schema divergence between extract/categorize/adviser calls.
  const chatText = messages.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
  const reply = await callClaude(chatText, {
    system,
    maxTokens: 700,
    temperature: 0.2,
    timeoutMs: 45_000,
  });

  if (!reply) {
    return NextResponse.json(
      { error: "Adviser call failed", code: "LLM_ERROR", detail: "Claude returned no response. Check server logs for the underlying HTTP error." },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true, reply });
}
