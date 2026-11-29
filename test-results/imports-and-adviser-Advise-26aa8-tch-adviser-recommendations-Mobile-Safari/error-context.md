# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: imports-and-adviser.spec.ts >> Adviser / AI Insights >> should fetch adviser recommendations
- Location: e2e\imports-and-adviser.spec.ts:262:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 401]
```

# Test source

```ts
  164 |     const response = await page.request.post("/api/import/commit", {
  165 |       data: {
  166 |         importId: "",
  167 |         personId: "",
  168 |       },
  169 |     });
  170 | 
  171 |     expect([400, 401]).toContain(response.status());
  172 |   });
  173 | 
  174 |   test("should handle duplicate imports", async ({ page }) => {
  175 |     // Same import committed twice should be idempotent
  176 |     const import1 = await page.request.post("/api/import/commit", {
  177 |       data: {
  178 |         importId: "import-123",
  179 |         personId: "person-123",
  180 |       },
  181 |     });
  182 | 
  183 |     const import2 = await page.request.post("/api/import/commit", {
  184 |       data: {
  185 |         importId: "import-123",
  186 |         personId: "person-123",
  187 |       },
  188 |     });
  189 | 
  190 |     // Both should succeed (idempotent)
  191 |     expect([200, 400, 401]).toContain(import1.status());
  192 |     expect([200, 400, 401]).toContain(import2.status());
  193 |   });
  194 | 
  195 |   test("should track import success", async ({ page }) => {
  196 |     const commitResponse = await page.request.post("/api/import/commit", {
  197 |       data: {
  198 |         importId: "import-123",
  199 |         personId: "person-123",
  200 |       },
  201 |     });
  202 | 
  203 |     // After commit, should be able to fetch it
  204 |     if (commitResponse.status() === 200) {
  205 |       const getResponse = await page.request.get("/api/imports/import-123");
  206 |       expect([200, 401]).toContain(getResponse.status());
  207 |     }
  208 |   });
  209 | });
  210 | 
  211 | test.describe("Banks Integration", () => {
  212 |   test("should navigate to banks page", async ({ page }) => {
  213 |     await page.goto("/banks");
  214 |     const url = page.url();
  215 |     expect(url).toMatch(/banks|login/);
  216 |   });
  217 | 
  218 |   test("should display connected banks", async ({ page }) => {
  219 |     await page.goto("/banks");
  220 | 
  221 |     if (!page.url().includes("/login")) {
  222 |       // Look for bank list
  223 |       const bankElements = await page.locator('[class*="bank"], [class*="account"]').count();
  224 |       expect(bankElements).toBeGreaterThanOrEqual(0);
  225 |     }
  226 |   });
  227 | 
  228 |   test("should allow connecting new bank", async ({ page }) => {
  229 |     await page.goto("/banks");
  230 | 
  231 |     if (!page.url().includes("/login")) {
  232 |       // Look for connect button
  233 |       const connectButton = page.locator('button:has-text("Connect"), button:has-text("Add Bank")');
  234 |       const connectButtonCount = await connectButton.count();
  235 |       expect(connectButtonCount).toBeGreaterThanOrEqual(0);
  236 |     }
  237 |   });
  238 | 
  239 |   test("should display bank sync status", async ({ page }) => {
  240 |     await page.goto("/banks");
  241 | 
  242 |     if (!page.url().includes("/login")) {
  243 |       const pageContent = await page.content();
  244 |       const hasStatusContent = /sync|connected|syncing|last sync/i.test(pageContent);
  245 |       expect(typeof hasStatusContent).toBe("boolean");
  246 |     }
  247 |   });
  248 | 
  249 |   test("should allow disconnecting bank", async ({ page }) => {
  250 |     await page.goto("/banks");
  251 | 
  252 |     if (!page.url().includes("/login")) {
  253 |       // Look for disconnect button
  254 |       const disconnectButton = page.locator('button:has-text("Disconnect"), button:has-text("Remove")');
  255 |       const disconnectButtonCount = await disconnectButton.count();
  256 |       expect(disconnectButtonCount).toBeGreaterThanOrEqual(0);
  257 |     }
  258 |   });
  259 | });
  260 | 
  261 | test.describe("Adviser / AI Insights", () => {
  262 |   test("should fetch adviser recommendations", async ({ page }) => {
  263 |     const response = await page.request.get("/api/adviser");
> 264 |     expect([200, 401]).toContain(response.status());
      |                        ^ Error: expect(received).toContain(expected) // indexOf
  265 | 
  266 |     if (response.status() === 200) {
  267 |       const data = await response.json();
  268 |       expect(typeof data).toBe("object");
  269 |     }
  270 |   });
  271 | 
  272 |   test("should provide spending insights", async ({ page }) => {
  273 |     const response = await page.request.get("/api/adviser");
  274 | 
  275 |     if (response.status() === 200) {
  276 |       const data = await response.json();
  277 |       // Should contain insights or recommendations
  278 |       expect(typeof data).toBe("object");
  279 |     }
  280 |   });
  281 | 
  282 |   test("should suggest budget adjustments", async ({ page }) => {
  283 |     const response = await page.request.get("/api/adviser");
  284 |     expect([200, 401]).toContain(response.status());
  285 |   });
  286 | 
  287 |   test("should analyze spending patterns", async ({ page }) => {
  288 |     // Both adviser and user-data should work together
  289 |     const adviserResponse = await page.request.get("/api/adviser");
  290 |     const userDataResponse = await page.request.get("/api/user-data");
  291 | 
  292 |     expect([200, 401]).toContain(adviserResponse.status());
  293 |     expect([200, 401]).toContain(userDataResponse.status());
  294 |   });
  295 | 
  296 |   test("should provide goal recommendations", async ({ page }) => {
  297 |     const response = await page.request.get("/api/adviser");
  298 |     expect([200, 401]).toContain(response.status());
  299 |   });
  300 | });
  301 | 
  302 | test.describe("Import Error Handling", () => {
  303 |   test("should handle malformed CSV", async ({ page }) => {
  304 |     const response = await page.request.post("/api/import/parse", {
  305 |       data: {
  306 |         type: "csv",
  307 |         content: "This is not valid CSV",
  308 |       },
  309 |     });
  310 | 
  311 |     expect([200, 400, 401]).toContain(response.status());
  312 |   });
  313 | 
  314 |   test("should handle empty file", async ({ page }) => {
  315 |     const response = await page.request.post("/api/import/parse", {
  316 |       data: {
  317 |         type: "csv",
  318 |         content: "",
  319 |       },
  320 |     });
  321 | 
  322 |     expect([400, 401]).toContain(response.status());
  323 |   });
  324 | 
  325 |   test("should validate file size limits", async ({ page }) => {
  326 |     // Check env for limits
  327 |     // NEXT_PUBLIC_MAX_PDF_KB=500
  328 |     // NEXT_PUBLIC_MAX_IMAGE_KB=250
  329 | 
  330 |     const pageContent = await page.content();
  331 |     expect(pageContent).toBeDefined();
  332 |   });
  333 | 
  334 |   test("should handle parse errors gracefully", async ({ page }) => {
  335 |     const response = await page.request.post("/api/import/parse", {
  336 |       data: {
  337 |         type: "unknown",
  338 |         content: "test",
  339 |       },
  340 |     });
  341 | 
  342 |     expect([400, 401]).toContain(response.status());
  343 |   });
  344 | });
  345 | 
  346 | test.describe("Import Recovery", () => {
  347 |   test("should allow re-importing failed statements", async ({ page }) => {
  348 |     const response = await page.request.post("/api/import/parse", {
  349 |       data: {
  350 |         type: "csv",
  351 |         content: "Date,Description,Amount\n2024-01-01,Test,100",
  352 |       },
  353 |     });
  354 | 
  355 |     expect([200, 400, 401]).toContain(response.status());
  356 |   });
  357 | 
  358 |   test("should track import errors", async ({ page }) => {
  359 |     // After failed import, errors should be reported
  360 |     const importResponse = await page.request.post("/api/import/parse", {
  361 |       data: {
  362 |         type: "csv",
  363 |         content: "Invalid CSV",
  364 |       },
```