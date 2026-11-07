# AGENTS.md — Track-MyMoney

Project-specific rules for AI coding agents working in this Next.js 16 app.

---

## Coding Behaviour (from Karpathy Guidelines)

**Think first, code second.**
- State assumptions before implementing. If unclear, ask — don't guess.
- If multiple approaches exist, name them. Don't pick silently.
- Push back on requests where a simpler path exists.

**Simplicity first.**
- Write the minimum code that solves the problem. Nothing speculative.
- No extra abstractions, configurability, or error handling for impossible cases.
- If it could be 50 lines, don't write 200.

**Surgical changes.**
- Touch only what the request requires. Don't improve adjacent code.
- Match existing style (indentation, naming, patterns) even if you'd do it differently.
- Remove imports/variables YOUR changes orphan. Leave pre-existing dead code alone.

**Goal-driven execution.**
- For multi-step tasks, state a brief plan with a verify step for each stage.
- Run `npm test` and `npm run build` after changes. Both must pass before reporting done.

---

## Project Stack

- **Framework:** Next.js 16 (App Router, Turbopack). Read `node_modules/next/dist/docs/` before using Next APIs — this version has breaking changes.
- **DB:** Neon Postgres via `@neondatabase/serverless`. Client is `src/lib/db.ts`.
- **Auth:** JWT / OTP email flow. Session helper: `src/lib/auth.ts → getSessionUser()`.
- **PDF parsing / AI categorization:** REMOVED. The old pipeline (`unpdf` + regex parser + Gemini categorizer + commit route) was wiped so it can be rebuilt from scratch. Only the file-picker UI in `src/components/dashboard/UploadSection.tsx` remains — it lets the user select a file into local state and stops there. No `/api/import/*` routes, no parser, no AI client.
- **Transaction storage:** ONE ROW PER STATEMENT in `imports.transactions` (JSONB). Existing rows still render via `src/lib/user-data.ts`; new import writes do not exist yet.
- **Styles:** CSS Modules (`*.module.css`). No Tailwind in this repo.

## Key Files

| File | Purpose |
|---|---|
| `src/lib/import/utils.ts` | `allowedCategories`, `formatMonth`, `monthLabelFromIso` — kept because other code still uses the taxonomy/month helpers. |
| `src/lib/user-data.ts` | `loadUserData(userId)` — reads `imports.transactions` JSONB and expands into per-month `Transaction[]`. |
| `src/app/api/transactions/[id]/route.ts` | PATCH a transaction cell. Id format `{importId}-{index}` → `jsonb_set` in place. `legacy-{rowId}` for pre-JSONB rows. |
| `src/components/dashboard/UploadSection.tsx` | Dashboard upload widget — **file picker only**. Stores the chosen `File` in local state; the parse/commit/AI flow it used to run was removed and needs to be rebuilt. |

## Vercel / Serverless Rules

- Do NOT add `export const runtime = "nodejs"` on routes — it conflicts with `cacheComponents` in `next.config.ts`.
- If adding a new native npm package, add it to `serverExternalPackages` in `next.config.ts`.
- Never log PDF content, statement text, API keys, or user tokens in any log or error response.

## Error Response Shape

API routes return structured JSON on failure:
```json
{ "error": "...", "code": "SNAKE_CASE", "detail": "...", "reqId": "imp_..." }
```
Keep this shape. The client reads `code` and `detail` to display meaningful messages.

## Tests & Build

```bash
npm test        # 53 tests, all must pass
npm run build   # Turbopack production build, must succeed
```
