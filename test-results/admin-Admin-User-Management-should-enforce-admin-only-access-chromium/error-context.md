# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin.spec.ts >> Admin User Management >> should enforce admin-only access
- Location: e2e\admin.spec.ts:130:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [401, 403, 200]
```

# Test source

```ts
  33  |     const response = await page.request.get("/api/admin/campaigns");
  34  |     expect([200, 403, 401]).toContain(response.status());
  35  |   });
  36  | 
  37  |   test("should create new campaign", async ({ page }) => {
  38  |     const response = await page.request.post("/api/admin/campaigns", {
  39  |       data: {
  40  |         name: "Test Campaign",
  41  |         description: "Test Description",
  42  |       },
  43  |     });
  44  | 
  45  |     expect([200, 400, 403, 401]).toContain(response.status());
  46  |   });
  47  | 
  48  |   test("should validate campaign data", async ({ page }) => {
  49  |     const response = await page.request.post("/api/admin/campaigns", {
  50  |       data: {}, // Missing required fields
  51  |     });
  52  | 
  53  |     expect([400, 403, 401]).toContain(response.status());
  54  |   });
  55  | 
  56  |   test("should update campaign", async ({ page }) => {
  57  |     const response = await page.request.patch("/api/admin/campaigns/campaign-123", {
  58  |       data: {
  59  |         name: "Updated Campaign",
  60  |       },
  61  |     });
  62  | 
  63  |     expect([200, 400, 403, 404, 401]).toContain(response.status());
  64  |   });
  65  | 
  66  |   test("should delete campaign", async ({ page }) => {
  67  |     const response = await page.request.delete("/api/admin/campaigns/campaign-123");
  68  |     expect([200, 404, 403, 401]).toContain(response.status());
  69  |   });
  70  | });
  71  | 
  72  | test.describe("Admin Notification Management", () => {
  73  |   test("should send admin notifications", async ({ page }) => {
  74  |     const response = await page.request.post("/api/admin/notifications", {
  75  |       data: {
  76  |         message: "Test notification",
  77  |         type: "info",
  78  |       },
  79  |     });
  80  | 
  81  |     expect([200, 400, 403, 401]).toContain(response.status());
  82  |   });
  83  | 
  84  |   test("should validate notification message", async ({ page }) => {
  85  |     const response = await page.request.post("/api/admin/notifications", {
  86  |       data: {
  87  |         message: "",
  88  |       },
  89  |     });
  90  | 
  91  |     expect([400, 403, 401]).toContain(response.status());
  92  |   });
  93  | 
  94  |   test("should broadcast to all users", async ({ page }) => {
  95  |     const response = await page.request.post("/api/admin/notifications", {
  96  |       data: {
  97  |         message: "System maintenance scheduled",
  98  |         type: "warning",
  99  |         broadcast: true,
  100 |       },
  101 |     });
  102 | 
  103 |     expect([200, 400, 403, 401]).toContain(response.status());
  104 |   });
  105 | 
  106 |   test("should send to specific users", async ({ page }) => {
  107 |     const response = await page.request.post("/api/admin/notifications", {
  108 |       data: {
  109 |         message: "Personal notification",
  110 |         userIds: ["user-123", "user-456"],
  111 |       },
  112 |     });
  113 | 
  114 |     expect([200, 400, 403, 401]).toContain(response.status());
  115 |   });
  116 | 
  117 |   test("should validate notification type", async ({ page }) => {
  118 |     const response = await page.request.post("/api/admin/notifications", {
  119 |       data: {
  120 |         message: "Test",
  121 |         type: "invalid-type",
  122 |       },
  123 |     });
  124 | 
  125 |     expect([400, 403, 401]).toContain(response.status());
  126 |   });
  127 | });
  128 | 
  129 | test.describe("Admin User Management", () => {
  130 |   test("should enforce admin-only access", async ({ page }) => {
  131 |     // Test that regular users can't access admin endpoints
  132 |     const response = await page.request.get("/api/admin/campaigns");
> 133 |     expect([401, 403, 200]).toContain(response.status());
      |                             ^ Error: expect(received).toContain(expected) // indexOf
  134 |   });
  135 | 
  136 |   test("should track admin actions", async ({ page }) => {
  137 |     // Admin actions should be logged
  138 |     const response = await page.request.post("/api/admin/notifications", {
  139 |       data: {
  140 |         message: "Test",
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
```