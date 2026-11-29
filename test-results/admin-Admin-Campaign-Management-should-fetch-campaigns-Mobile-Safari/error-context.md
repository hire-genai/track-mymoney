# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin.spec.ts >> Admin Campaign Management >> should fetch campaigns
- Location: e2e\admin.spec.ts:32:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 403, 401]
```

# Test source

```ts
  1   | import { test, expect } from "@playwright/test";
  2   | 
  3   | test.describe("Admin Features", () => {
  4   |   test("should navigate to admin page or redirect", async ({ page }) => {
  5   |     await page.goto("/admin");
  6   |     const url = page.url();
  7   |     // Should be on admin or redirected
  8   |     expect(url).toMatch(/admin|login|dashboard/);
  9   |   });
  10  | 
  11  |   test("should require admin privileges", async ({ page }) => {
  12  |     // Clear cookies to ensure not authenticated
  13  |     await page.context().clearCookies();
  14  | 
  15  |     const response = await page.request.get("/api/admin/campaigns");
  16  |     // Should require authentication
  17  |     expect([401, 403]).toContain(response.status());
  18  |   });
  19  | 
  20  |   test("should display admin dashboard if authorized", async ({ page }) => {
  21  |     await page.goto("/admin");
  22  | 
  23  |     if (!page.url().includes("/login") && page.url().includes("/admin")) {
  24  |       // Check for admin elements
  25  |       const pageContent = await page.content();
  26  |       expect(pageContent.length).toBeGreaterThan(0);
  27  |     }
  28  |   });
  29  | });
  30  | 
  31  | test.describe("Admin Campaign Management", () => {
  32  |   test("should fetch campaigns", async ({ page }) => {
  33  |     const response = await page.request.get("/api/admin/campaigns");
> 34  |     expect([200, 403, 401]).toContain(response.status());
      |                             ^ Error: expect(received).toContain(expected) // indexOf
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
  133 |     expect([401, 403, 200]).toContain(response.status());
  134 |   });
```