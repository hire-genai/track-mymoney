# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin.spec.ts >> Admin Error Handling >> should handle concurrent admin requests
- Location: e2e\admin.spec.ts:231:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 400, 403, 401]
```

# Test source

```ts
  141 |       },
  142 |     });
  143 | 
  144 |     // Verify endpoint exists and handles request appropriately
  145 |     expect([200, 400, 403, 401]).toContain(response.status());
  146 |   });
  147 | 
  148 |   test("should validate admin permissions", async ({ page }) => {
  149 |     // Clear authentication
  150 |     await page.context().clearCookies();
  151 | 
  152 |     const response = await page.request.post("/api/admin/campaigns", {
  153 |       data: { name: "Test" },
  154 |     });
  155 | 
  156 |     // Should reject unauthorized access
  157 |     expect([401, 403]).toContain(response.status());
  158 |   });
  159 | });
  160 | 
  161 | test.describe("Admin Dashboard Features", () => {
  162 |   test("should display user statistics", async ({ page }) => {
  163 |     await page.goto("/admin");
  164 | 
  165 |     if (!page.url().includes("/login") && page.url().includes("/admin")) {
  166 |       // Check for stat elements
  167 |       const statElements = await page.locator('[class*="stat"], [class*="card"]').count();
  168 |       expect(statElements).toBeGreaterThanOrEqual(0);
  169 |     }
  170 |   });
  171 | 
  172 |   test("should show system health", async ({ page }) => {
  173 |     await page.goto("/admin");
  174 | 
  175 |     if (!page.url().includes("/login") && page.url().includes("/admin")) {
  176 |       const pageContent = await page.content();
  177 |       // Check for health-related content
  178 |       expect(pageContent.length).toBeGreaterThan(0);
  179 |     }
  180 |   });
  181 | 
  182 |   test("should display activity logs", async ({ page }) => {
  183 |     await page.goto("/admin");
  184 | 
  185 |     if (!page.url().includes("/login") && page.url().includes("/admin")) {
  186 |       // Look for log elements
  187 |       const logElements = await page.locator('[class*="log"], table, [role="grid"]').count();
  188 |       expect(logElements).toBeGreaterThanOrEqual(0);
  189 |     }
  190 |   });
  191 | 
  192 |   test("should allow filtering and search", async ({ page }) => {
  193 |     await page.goto("/admin");
  194 | 
  195 |     if (!page.url().includes("/login") && page.url().includes("/admin")) {
  196 |       // Look for filter/search inputs
  197 |       const searchElements = await page.locator('input[placeholder*="search"], input[placeholder*="filter"]').count();
  198 |       expect(searchElements).toBeGreaterThanOrEqual(0);
  199 |     }
  200 |   });
  201 | });
  202 | 
  203 | test.describe("Admin Authorization", () => {
  204 |   test("should check admin email list", async ({ page }) => {
  205 |     // ADMIN_EMAILS=hello@track-mymoney.com from .env
  206 |     // Test that only authorized emails can access admin
  207 | 
  208 |     const response = await page.request.get("/api/admin/campaigns");
  209 |     // Response depends on current user
  210 |     expect([200, 401, 403]).toContain(response.status());
  211 |   });
  212 | 
  213 |   test("should handle multiple admin users", async ({ page }) => {
  214 |     // Even with multiple admins, authorization should work
  215 |     const response = await page.request.post("/api/admin/notifications", {
  216 |       data: {
  217 |         message: "Test",
  218 |       },
  219 |     });
  220 | 
  221 |     expect([200, 400, 401, 403]).toContain(response.status());
  222 |   });
  223 | });
  224 | 
  225 | test.describe("Admin Error Handling", () => {
  226 |   test("should handle invalid campaign ID", async ({ page }) => {
  227 |     const response = await page.request.get("/api/admin/campaigns/invalid-id");
  228 |     expect([200, 404, 403, 401]).toContain(response.status());
  229 |   });
  230 | 
  231 |   test("should handle concurrent admin requests", async ({ page }) => {
  232 |     // Send multiple requests
  233 |     const promises = [
  234 |       page.request.get("/api/admin/campaigns"),
  235 |       page.request.post("/api/admin/notifications", { data: { message: "Test" } }),
  236 |       page.request.get("/api/admin/campaigns"),
  237 |     ];
  238 | 
  239 |     const responses = await Promise.all(promises);
  240 |     responses.forEach((response) => {
> 241 |       expect([200, 400, 403, 401]).toContain(response.status());
      |                                    ^ Error: expect(received).toContain(expected) // indexOf
  242 |     });
  243 |   });
  244 | 
  245 |   test("should validate large payloads", async ({ page }) => {
  246 |     // Test with large message
  247 |     const largeMessage = "A".repeat(10000);
  248 |     const response = await page.request.post("/api/admin/notifications", {
  249 |       data: {
  250 |         message: largeMessage,
  251 |       },
  252 |     });
  253 | 
  254 |     expect([200, 400, 403, 401]).toContain(response.status());
  255 |   });
  256 | });
  257 | 
```