/**
 * Serverless pdfjs (bundled by `unpdf` as of 1.9.x) assumes the
 * Iterator Helpers global (`globalThis.Iterator.prototype`) exists.
 * That global is Node ≥ 22.5. On Node 20 the bundle throws
 *   ReferenceError: Iterator is not defined
 * at import time, even before any PDF is parsed.
 *
 * This shim installs a minimal `globalThis.Iterator` with a prototype object
 * on Node runtimes that pre-date the proposal. The pdfjs bundle then runs its
 * `typeof Iterator.prototype.join !== "function"` feature-detect successfully
 * and installs its own polyfills on top.
 *
 * Idempotent — safe to import multiple times.
 */

type AnyGlobal = typeof globalThis & { Iterator?: unknown; __tmmIteratorShim?: boolean };

export function installIteratorShim(): void {
  const g = globalThis as AnyGlobal;
  if (g.__tmmIteratorShim) return;
  if (typeof g.Iterator !== "undefined") { g.__tmmIteratorShim = true; return; }

  // Reach the real iterator prototype via a generator so pdfjs's polyfills
  // land on the shared prototype that spread (`[...it]`) actually uses.
  const genProto = Object.getPrototypeOf((function* () { /* noop */ })());
  const iteratorProto = Object.getPrototypeOf(genProto);

  const Iterator = function Iterator() {
    throw new TypeError("Iterator shim is not constructable");
  } as unknown as { prototype: object };
  Iterator.prototype = iteratorProto;

  // Plain assignment — Node 20 reserves `Iterator` as a non-configurable
  // binding so Object.defineProperty throws, but direct assignment on
  // globalThis succeeds.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (g as any).Iterator = Iterator;
  g.__tmmIteratorShim = true;
  if (process.env.NODE_ENV !== "production") {
    console.log("[iterator-shim] installed for Node", process.version);
  }
}

// Auto-install on module import so static importers (e.g. route files) get the
// shim in place before any dynamic import of `unpdf` or `unpdf/pdfjs` evaluates.
installIteratorShim();
