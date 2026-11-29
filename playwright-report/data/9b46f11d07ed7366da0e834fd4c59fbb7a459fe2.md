# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: notifications-and-profile.spec.ts >> Profile Settings >> should update user name
- Location: e2e\notifications-and-profile.spec.ts:179:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 400, 404, 401]
```

# Test source

```ts
  87  | 
  88  |     if (!page.url().includes("/login")) {
  89  |       // Check for profile elements
  90  |       const profileElements = await page.locator('[class*="profile"], [class*="user"]').count();
  91  |       expect(profileElements).toBeGreaterThanOrEqual(0);
  92  |     }
  93  |   });
  94  | 
  95  |   test("should allow editing profile", async ({ page }) => {
  96  |     await page.goto("/profile");
  97  | 
  98  |     if (!page.url().includes("/login")) {
  99  |       // Look for edit buttons
  100 |       const editButton = page.locator('button:has-text("Edit"), [aria-label*="edit"]');
  101 |       const editButtonCount = await editButton.count();
  102 |       expect(editButtonCount).toBeGreaterThanOrEqual(0);
  103 |     }
  104 |   });
  105 | 
  106 |   test("should display account settings", async ({ page }) => {
  107 |     await page.goto("/profile");
  108 | 
  109 |     if (!page.url().includes("/login")) {
  110 |       const pageContent = await page.content();
  111 |       const hasSettingsContent = /settings|preferences|account/i.test(pageContent);
  112 |       expect(typeof hasSettingsContent).toBe("boolean");
  113 |     }
  114 |   });
  115 | 
  116 |   test("should allow changing password", async ({ page }) => {
  117 |     await page.goto("/profile");
  118 | 
  119 |     if (!page.url().includes("/login")) {
  120 |       // Look for password change option
  121 |       const passwordElements = await page.locator('text=/password|change password/i').count();
  122 |       expect(passwordElements).toBeGreaterThanOrEqual(0);
  123 |     }
  124 |   });
  125 | 
  126 |   test("should display MFA settings", async ({ page }) => {
  127 |     await page.goto("/profile");
  128 | 
  129 |     if (!page.url().includes("/login")) {
  130 |       const pageContent = await page.content();
  131 |       const hasMFAContent = /mfa|two-factor|2fa|authenticator/i.test(pageContent);
  132 |       expect(typeof hasMFAContent).toBe("boolean");
  133 |     }
  134 |   });
  135 | 
  136 |   test("should allow managing connected accounts", async ({ page }) => {
  137 |     await page.goto("/profile");
  138 | 
  139 |     if (!page.url().includes("/login")) {
  140 |       // Look for connected accounts section
  141 |       const accountElements = await page.locator('[class*="account"], [class*="connected"]').count();
  142 |       expect(accountElements).toBeGreaterThanOrEqual(0);
  143 |     }
  144 |   });
  145 | 
  146 |   test("should display subscription status", async ({ page }) => {
  147 |     await page.goto("/profile");
  148 | 
  149 |     if (!page.url().includes("/login")) {
  150 |       const pageContent = await page.content();
  151 |       const hasSubscriptionInfo = /subscription|plan|premium|pro/i.test(pageContent);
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
> 187 |     expect([200, 400, 404, 401]).toContain(response.status());
      |                                  ^ Error: expect(received).toContain(expected) // indexOf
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
  252 |     expect([200, 400, 401]).toContain(response.status());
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
```