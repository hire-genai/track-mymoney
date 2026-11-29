# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: notifications-and-profile.spec.ts >> Data Export and Privacy >> should handle privacy preferences
- Location: e2e\notifications-and-profile.spec.ts:241:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 400, 401]
```

# Test source

```ts
  152 |       expect(typeof hasSubscriptionInfo).toBe("boolean");
  153 |     }
  154 |   });
  155 | 
  156 |   test("should allow logout from profile", async ({ page }) => {
  157 |     await page.goto("/profile");
  158 | 
  159 |     if (!page.url().includes("/login")) {
  160 |       // Look for logout button
  161 |       const logoutButton = page.locator('button:has-text("Logout"), button:has-text("Sign Out")');
  162 |       const logoutButtonCount = await logoutButton.count();
  163 |       expect(logoutButtonCount).toBeGreaterThanOrEqual(0);
  164 |     }
  165 |   });
  166 | 
  167 |   test("should display data privacy options", async ({ page }) => {
  168 |     await page.goto("/profile");
  169 | 
  170 |     if (!page.url().includes("/login")) {
  171 |       const pageContent = await page.content();
  172 |       const hasPrivacyContent = /privacy|export|delete|gdpr/i.test(pageContent);
  173 |       expect(typeof hasPrivacyContent).toBe("boolean");
  174 |     }
  175 |   });
  176 | });
  177 | 
  178 | test.describe("Profile Settings", () => {
  179 |   test("should update user name", async ({ page }) => {
  180 |     // This would typically be done through the profile UI or API
  181 |     const response = await page.request.patch("/api/auth/me", {
  182 |       data: {
  183 |         name: "Updated Name",
  184 |       },
  185 |     });
  186 | 
  187 |     expect([200, 400, 404, 401]).toContain(response.status());
  188 |   });
  189 | 
  190 |   test("should validate email changes", async ({ page }) => {
  191 |     const response = await page.request.patch("/api/auth/me", {
  192 |       data: {
  193 |         email: "newemail@example.com",
  194 |       },
  195 |     });
  196 | 
  197 |     expect([200, 400, 401]).toContain(response.status());
  198 |   });
  199 | 
  200 |   test("should handle profile picture upload", async ({ page }) => {
  201 |     // Look for file input
  202 |     const fileInput = page.locator('input[type="file"][accept*="image"]');
  203 |     const fileInputCount = await fileInput.count();
  204 |     expect(fileInputCount).toBeGreaterThanOrEqual(0);
  205 |   });
  206 | 
  207 |   test("should display profile completeness", async ({ page }) => {
  208 |     await page.goto("/profile");
  209 | 
  210 |     if (!page.url().includes("/login")) {
  211 |       // Check for profile completeness indicator
  212 |       const completenessElements = await page.locator('[class*="complete"], [class*="progress"]').count();
  213 |       expect(completenessElements).toBeGreaterThanOrEqual(0);
  214 |     }
  215 |   });
  216 | });
  217 | 
  218 | test.describe("Data Export and Privacy", () => {
  219 |   test("should allow exporting user data", async ({ page }) => {
  220 |     await page.goto("/profile");
  221 | 
  222 |     if (!page.url().includes("/login")) {
  223 |       // Look for export button
  224 |       const exportButton = page.locator('button:has-text("Export"), button:has-text("Download")');
  225 |       const exportButtonCount = await exportButton.count();
  226 |       expect(exportButtonCount).toBeGreaterThanOrEqual(0);
  227 |     }
  228 |   });
  229 | 
  230 |   test("should display data deletion option", async ({ page }) => {
  231 |     await page.goto("/profile");
  232 | 
  233 |     if (!page.url().includes("/login")) {
  234 |       // Look for delete account option
  235 |       const deleteButton = page.locator('button:has-text("Delete Account"), button:has-text("Delete")');
  236 |       const deleteButtonCount = await deleteButton.count();
  237 |       expect(deleteButtonCount).toBeGreaterThanOrEqual(0);
  238 |     }
  239 |   });
  240 | 
  241 |   test("should handle privacy preferences", async ({ page }) => {
  242 |     // Check for privacy settings endpoint
  243 |     const response = await page.request.patch("/api/auth/me", {
  244 |       data: {
  245 |         privacyPreferences: {
  246 |           shareData: false,
  247 |           analytics: false,
  248 |         },
  249 |       },
  250 |     });
  251 | 
> 252 |     expect([200, 400, 401]).toContain(response.status());
      |                             ^ Error: expect(received).toContain(expected) // indexOf
  253 |   });
  254 | 
  255 |   test("should require confirmation for data deletion", async ({ page }) => {
  256 |     // Data deletion should require multiple confirmations
  257 |     const response = await page.request.delete("/api/auth/account");
  258 |     expect([200, 400, 401]).toContain(response.status());
  259 |   });
  260 | });
  261 | 
  262 | test.describe("Notification Preferences", () => {
  263 |   test("should allow setting notification preferences", async ({ page }) => {
  264 |     const response = await page.request.patch("/api/auth/me", {
  265 |       data: {
  266 |         notificationPreferences: {
  267 |           budget: true,
  268 |           goals: true,
  269 |           spending: false,
  270 |           sharing: true,
  271 |         },
  272 |       },
  273 |     });
  274 | 
  275 |     expect([200, 400, 401]).toContain(response.status());
  276 |   });
  277 | 
  278 |   test("should handle email notification settings", async ({ page }) => {
  279 |     const response = await page.request.patch("/api/auth/me", {
  280 |       data: {
  281 |         emailNotifications: {
  282 |           weekly: true,
  283 |           alerts: true,
  284 |           promotions: false,
  285 |         },
  286 |       },
  287 |     });
  288 | 
  289 |     expect([200, 400, 401]).toContain(response.status());
  290 |   });
  291 | 
  292 |   test("should handle push notification settings", async ({ page }) => {
  293 |     const response = await page.request.patch("/api/auth/me", {
  294 |       data: {
  295 |         pushNotifications: {
  296 |           enabled: true,
  297 |           alerts: true,
  298 |         },
  299 |       },
  300 |     });
  301 | 
  302 |     expect([200, 400, 401]).toContain(response.status());
  303 |   });
  304 | });
  305 | 
  306 | test.describe("Profile Mobile Responsiveness", () => {
  307 |   test("should render profile on mobile", async ({ browser }) => {
  308 |     const context = await browser.createContext({
  309 |       viewport: { width: 375, height: 667 },
  310 |     });
  311 |     const page = await context.newPage();
  312 | 
  313 |     await page.goto("/profile");
  314 |     const url = page.url();
  315 |     expect(url).toMatch(/profile|login/);
  316 | 
  317 |     await context.close();
  318 |   });
  319 | 
  320 |   test("should render profile on tablet", async ({ browser }) => {
  321 |     const context = await browser.createContext({
  322 |       viewport: { width: 768, height: 1024 },
  323 |     });
  324 |     const page = await context.newPage();
  325 | 
  326 |     await page.goto("/profile");
  327 |     const url = page.url();
  328 |     expect(url).toMatch(/profile|login/);
  329 | 
  330 |     await context.close();
  331 |   });
  332 | });
  333 | 
```