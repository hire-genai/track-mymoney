# Track-MyMoney

A personal finance tracker built on Next.js 16 that ingests bank statements (PDF / CSV / TXT), auto-categorizes transactions with an LLM, and visualizes spending across people, months, categories, and goals.

> Repo entry points for AI agents: [AGENTS.md](AGENTS.md) (rules) and [TRACK-MYMONEY.md](TRACK-MYMONEY.md) (file map + session log). This README is a human-oriented overview with observations.

---

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16.4.3 (App Router, Turbopack, `cacheComponents` on) |
| UI | React 19.3 + CSS Modules (no Tailwind) |
| DB | Neon serverless Postgres (`@neondatabase/serverless`) |
| Auth | Email + 6-digit OTP, JWT session cookie (`jose`) |
| Mail | Nodemailer (SMTP) |
| PDF parsing | `unpdf` (serverless pdfjs build) |
| AI categorization | OpenRouter — `meta-llama/llama-3.3-70b-instruct:free` primary, Gemini 2.0 Flash + Mistral Small 3.1 24B as fallbacks |
| Validation | `zod` v4 |
| Tests | `tsx --test` (node built-in runner) |

Scripts: `npm run dev` · `npm run build` · `npm start` · `npm test` · `npm run lint`

---

## High-level architecture

```
                 ┌──────────────┐
  Upload PDF/CSV │ UploadSection│───► /api/import/parse ───► unpdf + regex parser (deterministic)
                 └──────┬───────┘                                   │
                        │                                           ▼
                        │                           /api/import/ai-categorize (OpenRouter)
                        │                                           │ graceful fallback
                        ▼                                           ▼
                 /api/import/commit ──► imports table (ONE ROW/STATEMENT, JSONB array of txns)
                                                       │
                                                       ▼
                                        loadUserData() expands JSONB → Transaction[]
                                                       │
                                                       ▼
                                           Dashboard (KPIs, months, goals, compare)
```

### Data model (Neon) — [drizzle/schema.sql](drizzle/schema.sql)
- `users` — id, email, name, timestamps.
- `otps` — OTP hashes with expiry + attempt counter.
- `imports` — one row per uploaded statement. Transactions live inside a JSONB array (`transactions` column). Deduplicated by `(user_id, file_hash)` unique index.
- The legacy per-row `transactions` table is explicitly **dropped** by schema — a hard design decision to keep each statement's context together for the LLM.

### Key folders
- [src/app/api/](src/app/api/) — auth, import (parse/commit/classify/recategorize), imports CRUD, transaction PATCH/DELETE.
- [src/lib/import/](src/lib/import/) — `parser.ts`, `categorize.ts` (keyword rules), `ai-categorize.ts` (LLM), `utils.ts` (shared categories + helpers).
- [src/lib/db.ts](src/lib/db.ts), [src/lib/auth.ts](src/lib/auth.ts), [src/lib/user-data.ts](src/lib/user-data.ts), [src/lib/finance-data.ts](src/lib/finance-data.ts), [src/lib/finance-calc.ts](src/lib/finance-calc.ts).
- [src/components/dashboard/](src/components/dashboard/) — 18 widgets (KPIs, months, goals, couple comparison, statements, upload).
- [src/components/landing/](src/components/landing/), [auth/](src/components/auth/), [import/](src/components/import/), [pwa/](src/components/pwa/), [share/](src/components/share/).
- [public/sw.js](public/sw.js) + [public/manifest.webmanifest](public/manifest.webmanifest) — installable PWA.
- [tests/](tests/) — 6 test files covering parser, auth, merchant, months, ai-categorize, upload state.

---

## Request flow — importing a statement

1. **Parse** ([src/app/api/import/parse/route.ts](src/app/api/import/parse/route.ts)): extract text via `unpdf` → run regex parser in [src/lib/import/parser.ts](src/lib/import/parser.ts) (balance-delta decides debit vs credit) → return candidate transactions.
2. **Categorize** ([src/lib/import/ai-categorize.ts](src/lib/import/ai-categorize.ts)): batches of 25, concurrency 3, 55 s timeout + 1 retry, reasoning tokens disabled. Falls back to keyword rules ([src/lib/import/categorize.ts](src/lib/import/categorize.ts)) on any failure.
3. **Commit** ([src/app/api/import/commit/route.ts](src/app/api/import/commit/route.ts)): a single INSERT into `imports` with `ON CONFLICT (user_id, file_hash) DO UPDATE` for idempotent re-upload.
4. **Edit** ([src/app/api/transactions/[id]/route.ts](src/app/api/transactions/%5Bid%5D/route.ts)): composite id `{importId}-{index}` → `jsonb_set` mutates the row in place.

### Error contract
API routes return `{ error, code: SNAKE_CASE, detail, reqId }` — the client branches on `code`.

---

## Environment variables

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres connection string. |
| `SESSION_SECRET` / JWT secret | Signs session cookies. |
| `SMTP_*` | Nodemailer transport for OTP email. |
| `OPENROUTER_API_KEY` | AI categorization; absence → keyword fallback. |

(Confirm exact names in [src/lib/auth.ts](src/lib/auth.ts), [src/lib/mailer.ts](src/lib/mailer.ts), and the ai-categorize module.)

---

## Testing & build

```bash
npm test        # node test runner via tsx — must all pass
npm run build   # Turbopack production build — must succeed
```

AGENTS.md states 53 tests as the bar; 6 test files currently house those cases.

---

## Observations

Things worth flagging after reading the tree:

1. **Schema drift between docs and code.** [TRACK-MYMONEY.md](TRACK-MYMONEY.md) still names the model as `nvidia/nemotron-3-ultra-550b-a55b:free` with batches of 40, while [AGENTS.md](AGENTS.md) (authoritative) names Llama 3.3 70B with Gemini + Mistral fallbacks, batches of 25. Someone updated AGENTS.md but not the project map.
2. **No README was present** before this file. The project relied entirely on AI-agent-oriented markdown. Fine for solo/AI workflow, friction for a new human contributor.
3. **No `.env.example`.** Required env vars are discoverable only by reading `lib/` — add one to shrink the onboarding path.
4. **Single-row-per-statement is a load-bearing decision**, called out explicitly in schema, AGENTS.md, and the commit route. Future agents who try to "normalize" into a per-row `transactions` table will break the categorizer context and the edit path (`jsonb_set` on composite ids).
5. **Runtime schema bootstrapping** — `ensureSchema()` runs at request time from [src/lib/db.ts](src/lib/db.ts) instead of via migrations. The `drizzle/` folder holds only `schema.sql` as a reference; there's no Drizzle ORM dependency in `package.json`. The directory name is misleading.
6. **Vercel constraints are sharp**: `cacheComponents: true` in [next.config.ts](next.config.ts) is incompatible with per-route `export const runtime = "nodejs"`. `unpdf` is pinned in `serverExternalPackages`. Any new native dep needs the same treatment.
7. **No lint/test in CI config visible in the repo root** (no `.github/workflows/`). The `main` branch policy is enforced by convention + AGENTS.md only.
8. **PWA is wired but subtle** — [public/sw.js](public/sw.js) ships with a `no-cache` header configured in [next.config.ts](next.config.ts). Worth knowing before debugging stale-cache reports.
9. **PII / secret hygiene** — AGENTS.md forbids logging PDF content, statement text, API keys, or user tokens. Error responses use a `reqId` for correlation instead of echoing payloads. Keep this contract when adding new routes.
10. **Free-tier LLM reliance.** All three OpenRouter models are `:free` variants. Rate limits / availability are unpredictable; the keyword fallback is not decorative — it's the real safety net.
11. **Tech-debt smells worth a pass:** a stray [src/proxy.ts](src/proxy.ts) at the top of `src/` (unusual placement — check whether it's dead); `TRACK-MYMONEY.md` logs duplicated in `AGENTS.md`; no `types` export surface — deep imports from `src/lib/*` are ubiquitous.
12. **No `.gitignore`/`.env` visible from root listing** — verify secrets aren't tracked before pushing (history already merged via PRs #5 and #6).

---

## Suggested next steps (not applied)

- Reconcile [TRACK-MYMONEY.md](TRACK-MYMONEY.md) with current AI model/batch config.
- Add `.env.example` and a short "first run" section.
- Rename or remove the misleading `drizzle/` folder, or actually adopt Drizzle for migrations.
- Add a minimal GitHub Actions workflow running `npm test` + `npm run build` on PRs to `main`.
