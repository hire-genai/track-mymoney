# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: household.spec.ts >> Partner Management >> should update partner information
- Location: e2e\household.spec.ts:78:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 400, 401]
```

# Test source

```ts
  1   | import { test, expect } from "@playwright/test";
  2   | 
  3   | test.describe("Household Features", () => {
  4   |   test("should navigate to household pages or redirect", async ({ page }) => {
  5   |     await page.goto("/dashboard");
  6   |     const url = page.url();
  7   |     expect(url).toMatch(/dashboard|login/);
  8   |   });
  9   | 
  10  |   test("should display household summary", async ({ page }) => {
  11  |     // Fetch household data via API
  12  |     const response = await page.request.get("/api/household/summary");
  13  |     expect([200, 401]).toContain(response.status());
  14  | 
  15  |     if (response.status() === 200) {
  16  |       const data = await response.json();
  17  |       expect(typeof data).toBe("object");
  18  |     }
  19  |   });
  20  | 
  21  |   test("should display household goals", async ({ page }) => {
  22  |     const response = await page.request.get("/api/household/goals");
  23  |     expect([200, 401]).toContain(response.status());
  24  | 
  25  |     if (response.status() === 200) {
  26  |       const data = await response.json();
  27  |       expect(Array.isArray(data) || typeof data === "object").toBe(true);
  28  |     }
  29  |   });
  30  | });
  31  | 
  32  | test.describe("Household Invitation Flow", () => {
  33  |   test("should handle household invitation", async ({ page }) => {
  34  |     const inviteResponse = await page.request.post("/api/household/invite", {
  35  |       data: {
  36  |         email: "partner@example.com",
  37  |       },
  38  |     });
  39  | 
  40  |     expect([200, 400, 401]).toContain(inviteResponse.status());
  41  |   });
  42  | 
  43  |   test("should validate invite email", async ({ page }) => {
  44  |     // Test with invalid email
  45  |     const inviteResponse = await page.request.post("/api/household/invite", {
  46  |       data: {
  47  |         email: "invalid-email",
  48  |       },
  49  |     });
  50  | 
  51  |     expect([400, 401]).toContain(inviteResponse.status());
  52  |   });
  53  | 
  54  |   test("should handle joining household", async ({ page }) => {
  55  |     const response = await page.request.post("/api/household/join", {
  56  |       data: {
  57  |         inviteCode: "test-invite-code",
  58  |       },
  59  |     });
  60  | 
  61  |     expect([200, 400, 401]).toContain(response.status());
  62  |   });
  63  | 
  64  |   test("should validate invite code", async ({ page }) => {
  65  |     // Test with invalid code
  66  |     const response = await page.request.post("/api/household/join", {
  67  |       data: {
  68  |         inviteCode: "invalid-code",
  69  |       },
  70  |     });
  71  | 
  72  |     // Should reject invalid code
  73  |     expect([400, 401]).toContain(response.status());
  74  |   });
  75  | });
  76  | 
  77  | test.describe("Partner Management", () => {
  78  |   test("should update partner information", async ({ page }) => {
  79  |     const response = await page.request.post("/api/household/partner", {
  80  |       data: {
  81  |         name: "Partner Name",
  82  |         email: "partner@example.com",
  83  |       },
  84  |     });
  85  | 
> 86  |     expect([200, 400, 401]).toContain(response.status());
      |                             ^ Error: expect(received).toContain(expected) // indexOf
  87  |   });
  88  | 
  89  |   test("should handle partner asset access", async ({ page }) => {
  90  |     const response = await page.request.post("/api/household/partner/asset-access", {
  91  |       data: {
  92  |         assetId: "asset-123",
  93  |         canAccess: true,
  94  |       },
  95  |     });
  96  | 
  97  |     expect([200, 400, 401]).toContain(response.status());
  98  |   });
  99  | 
  100 |   test("should revoke partner asset access", async ({ page }) => {
  101 |     const response = await page.request.post("/api/household/partner/asset-access", {
  102 |       data: {
  103 |         assetId: "asset-123",
  104 |         canAccess: false,
  105 |       },
  106 |     });
  107 | 
  108 |     expect([200, 400, 401]).toContain(response.status());
  109 |   });
  110 | 
  111 |   test("should validate asset ID for access control", async ({ page }) => {
  112 |     const response = await page.request.post("/api/household/partner/asset-access", {
  113 |       data: {
  114 |         assetId: "",
  115 |         canAccess: true,
  116 |       },
  117 |     });
  118 | 
  119 |     // Should validate asset ID
  120 |     expect([400, 401]).toContain(response.status());
  121 |   });
  122 | });
  123 | 
  124 | test.describe("Join Household Page", () => {
  125 |   test("should navigate to join page", async ({ page }) => {
  126 |     await page.goto("/join");
  127 |     const url = page.url();
  128 |     expect(url).toMatch(/join|login/);
  129 |   });
  130 | 
  131 |   test("should display join form", async ({ page }) => {
  132 |     await page.goto("/join");
  133 | 
  134 |     if (!page.url().includes("/login")) {
  135 |       // Check for form inputs
  136 |       const inputs = await page.locator('input[type="text"], input[type="email"]').count();
  137 |       expect(inputs).toBeGreaterThanOrEqual(0);
  138 |     }
  139 |   });
  140 | 
  141 |   test("should handle invite code submission", async ({ page }) => {
  142 |     await page.goto("/join");
  143 | 
  144 |     if (!page.url().includes("/login")) {
  145 |       const inviteInput = page.locator('input[placeholder*="invite"], input[placeholder*="code"]');
  146 |       if (await inviteInput.isVisible().catch(() => false)) {
  147 |         await inviteInput.fill("test-code");
  148 |         const submitButton = page.locator('button[type="submit"]');
  149 |         await submitButton.click();
  150 |       }
  151 |     }
  152 |   });
  153 | });
  154 | 
  155 | test.describe("Household Sharing Features", () => {
  156 |   test("should display shared transactions", async ({ page }) => {
  157 |     const response = await page.request.get("/api/user-data");
  158 |     expect([200, 401]).toContain(response.status());
  159 |   });
  160 | 
  161 |   test("should handle viewing partner transactions", async ({ page }) => {
  162 |     // Test accessing household transactions
  163 |     const response = await page.request.get("/api/household/summary");
  164 |     expect([200, 401]).toContain(response.status());
  165 |   });
  166 | 
  167 |   test("should maintain transaction privacy based on access", async ({ page }) => {
  168 |     // Test that partner asset access is respected
  169 |     const response = await page.request.get("/api/household/partner/asset-access");
  170 |     expect([200, 404, 401]).toContain(response.status());
  171 |   });
  172 | 
  173 |   test("should sync household data", async ({ page }) => {
  174 |     // Verify household data is properly synchronized
  175 |     const summary = await page.request.get("/api/household/summary");
  176 |     const goals = await page.request.get("/api/household/goals");
  177 | 
  178 |     expect([200, 401]).toContain(summary.status());
  179 |     expect([200, 401]).toContain(goals.status());
  180 |   });
  181 | });
  182 | 
  183 | test.describe("Household Goal Sharing", () => {
  184 |   test("should display shared goals", async ({ page }) => {
  185 |     const response = await page.request.get("/api/household/goals");
  186 |     expect([200, 401]).toContain(response.status());
```