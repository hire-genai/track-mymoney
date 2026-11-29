# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> Dashboard Mobile Responsiveness >> should render on mobile viewport
- Location: e2e\dashboard.spec.ts:262:3

# Error details

```
TypeError: browser.createContext is not a function
```

# Test source

```ts
  163 |   });
  164 | 
  165 |   test("should allow person selection", async ({ page }) => {
  166 |     await page.goto("/dashboard/import");
  167 | 
  168 |     if (!page.url().includes("/login")) {
  169 |       // Look for person/account selector
  170 |       const selectElements = await page.locator("select, [role='combobox']").count();
  171 |       expect(selectElements).toBeGreaterThanOrEqual(0);
  172 |     }
  173 |   });
  174 | });
  175 | 
  176 | test.describe("Dashboard KPIs and Metrics", () => {
  177 |   test("should display spending metrics", async ({ page }) => {
  178 |     await page.goto("/dashboard");
  179 | 
  180 |     if (!page.url().includes("/login")) {
  181 |       // Look for metrics display
  182 |       const metricElements = await page.locator('[class*="metric"], [class*="kpi"], [class*="stat"]').count();
  183 |       expect(metricElements).toBeGreaterThanOrEqual(0);
  184 |     }
  185 |   });
  186 | 
  187 |   test("should show total spending", async ({ page }) => {
  188 |     await page.goto("/dashboard");
  189 | 
  190 |     if (!page.url().includes("/login")) {
  191 |       const pageContent = await page.content();
  192 |       const hasSpendingInfo = /total|spending|spent|\$/i.test(pageContent);
  193 |       expect(typeof hasSpendingInfo).toBe("boolean");
  194 |     }
  195 |   });
  196 | 
  197 |   test("should display budget status", async ({ page }) => {
  198 |     await page.goto("/dashboard");
  199 | 
  200 |     if (!page.url().includes("/login")) {
  201 |       const pageContent = await page.content();
  202 |       const hasBudgetStatus = /over budget|under budget|on track|budget/i.test(pageContent);
  203 |       expect(typeof hasBudgetStatus).toBe("boolean");
  204 |     }
  205 |   });
  206 | 
  207 |   test("should show category breakdown", async ({ page }) => {
  208 |     await page.goto("/dashboard");
  209 | 
  210 |     if (!page.url().includes("/login")) {
  211 |       // Look for category-related elements
  212 |       const categoryElements = await page.locator('[class*="category"], [class*="Category"]').count();
  213 |       expect(categoryElements).toBeGreaterThanOrEqual(0);
  214 |     }
  215 |   });
  216 | });
  217 | 
  218 | test.describe("Dashboard Actions", () => {
  219 |   test("should handle transaction editing", async ({ page }) => {
  220 |     await page.goto("/dashboard");
  221 | 
  222 |     if (!page.url().includes("/login")) {
  223 |       // Look for edit buttons
  224 |       const editButtons = await page.locator('button:has-text("Edit"), [aria-label*="edit"]').count();
  225 |       expect(editButtons).toBeGreaterThanOrEqual(0);
  226 |     }
  227 |   });
  228 | 
  229 |   test("should handle transaction deletion", async ({ page }) => {
  230 |     await page.goto("/dashboard");
  231 | 
  232 |     if (!page.url().includes("/login")) {
  233 |       // Look for delete buttons
  234 |       const deleteButtons = await page.locator('button:has-text("Delete"), [aria-label*="delete"]').count();
  235 |       expect(deleteButtons).toBeGreaterThanOrEqual(0);
  236 |     }
  237 |   });
  238 | 
  239 |   test("should handle adding manual transactions", async ({ page }) => {
  240 |     await page.goto("/dashboard");
  241 | 
  242 |     if (!page.url().includes("/login")) {
  243 |       // Look for add button
  244 |       const addButton = page.locator('button:has-text("Add"), button:has-text("+")');
  245 |       const addButtonCount = await addButton.count();
  246 |       expect(addButtonCount).toBeGreaterThanOrEqual(0);
  247 |     }
  248 |   });
  249 | 
  250 |   test("should display floating action bar if present", async ({ page }) => {
  251 |     await page.goto("/dashboard");
  252 | 
  253 |     if (!page.url().includes("/login")) {
  254 |       // Look for floating action bar
  255 |       const fabElements = await page.locator('[class*="fab"], [class*="floating"]').count();
  256 |       expect(fabElements).toBeGreaterThanOrEqual(0);
  257 |     }
  258 |   });
  259 | });
  260 | 
  261 | test.describe("Dashboard Mobile Responsiveness", () => {
  262 |   test("should render on mobile viewport", async ({ browser }) => {
> 263 |     const context = await browser.createContext({
      |                                   ^ TypeError: browser.createContext is not a function
  264 |       viewport: { width: 375, height: 667 },
  265 |     });
  266 |     const page = await context.newPage();
  267 | 
  268 |     await page.goto("/dashboard");
  269 |     const url = page.url();
  270 |     expect(url).toMatch(/dashboard|login/);
  271 | 
  272 |     await context.close();
  273 |   });
  274 | 
  275 |   test("should render on tablet viewport", async ({ browser }) => {
  276 |     const context = await browser.createContext({
  277 |       viewport: { width: 768, height: 1024 },
  278 |     });
  279 |     const page = await context.newPage();
  280 | 
  281 |     await page.goto("/dashboard");
  282 |     const url = page.url();
  283 |     expect(url).toMatch(/dashboard|login/);
  284 | 
  285 |     await context.close();
  286 |   });
  287 | 
  288 |   test("should render on desktop viewport", async ({ browser }) => {
  289 |     const context = await browser.createContext({
  290 |       viewport: { width: 1920, height: 1080 },
  291 |     });
  292 |     const page = await context.newPage();
  293 | 
  294 |     await page.goto("/dashboard");
  295 |     const url = page.url();
  296 |     expect(url).toMatch(/dashboard|login/);
  297 | 
  298 |     await context.close();
  299 |   });
  300 | });
  301 | 
```