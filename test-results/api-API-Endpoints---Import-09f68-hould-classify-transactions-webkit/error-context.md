# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api.spec.ts >> API Endpoints - Import/Parse >> POST /api/import/classify - should classify transactions
- Location: e2e\api.spec.ts:64:3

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
  3   | test.describe("API Endpoints - User Data", () => {
  4   |   test("GET /api/auth/me - should return user info or 401", async ({ page }) => {
  5   |     const response = await page.request.get("/api/auth/me");
  6   |     expect([200, 401]).toContain(response.status());
  7   | 
  8   |     if (response.status() === 200) {
  9   |       const data = await response.json();
  10  |       expect(data).toHaveProperty("id");
  11  |       expect(data).toHaveProperty("email");
  12  |     }
  13  |   });
  14  | 
  15  |   test("GET /api/user-data - should return user transactions or 401", async ({ page }) => {
  16  |     const response = await page.request.get("/api/user-data");
  17  |     expect([200, 401]).toContain(response.status());
  18  | 
  19  |     if (response.status() === 200) {
  20  |       const data = await response.json();
  21  |       expect(typeof data).toBe("object");
  22  |     }
  23  |   });
  24  | 
  25  |   test("GET /api/usage - should return usage stats or 401", async ({ page }) => {
  26  |     const response = await page.request.get("/api/usage");
  27  |     expect([200, 401]).toContain(response.status());
  28  |   });
  29  | });
  30  | 
  31  | test.describe("API Endpoints - Import/Parse", () => {
  32  |   test("POST /api/import/parse - should handle CSV parsing", async ({ page }) => {
  33  |     const response = await page.request.post("/api/import/parse", {
  34  |       data: {
  35  |         type: "csv",
  36  |         content: "Date,Description,Amount\n2024-01-01,Test,100",
  37  |       },
  38  |     });
  39  | 
  40  |     expect([200, 400, 401]).toContain(response.status());
  41  |   });
  42  | 
  43  |   test("GET /api/imports - should return imports list or 401", async ({ page }) => {
  44  |     const response = await page.request.get("/api/imports");
  45  |     expect([200, 401]).toContain(response.status());
  46  | 
  47  |     if (response.status() === 200) {
  48  |       const data = await response.json();
  49  |       expect(Array.isArray(data)).toBe(true);
  50  |     }
  51  |   });
  52  | 
  53  |   test("POST /api/import/commit - should handle transaction commit", async ({ page }) => {
  54  |     const response = await page.request.post("/api/import/commit", {
  55  |       data: {
  56  |         importId: "test-123",
  57  |         personId: "person-123",
  58  |       },
  59  |     });
  60  | 
  61  |     expect([200, 400, 401]).toContain(response.status());
  62  |   });
  63  | 
  64  |   test("POST /api/import/classify - should classify transactions", async ({ page }) => {
  65  |     const response = await page.request.post("/api/import/classify", {
  66  |       data: {
  67  |         transactions: [
  68  |           {
  69  |             description: "COFFEE SHOP",
  70  |             amount: 5,
  71  |           },
  72  |         ],
  73  |       },
  74  |     });
  75  | 
> 76  |     expect([200, 400, 401]).toContain(response.status());
      |                             ^ Error: expect(received).toContain(expected) // indexOf
  77  |   });
  78  | 
  79  |   test("POST /api/import/recategorize - should recategorize transaction", async ({ page }) => {
  80  |     const response = await page.request.post("/api/import/recategorize", {
  81  |       data: {
  82  |         transactionId: "test-123",
  83  |         newCategory: "Food & Drink",
  84  |       },
  85  |     });
  86  | 
  87  |     expect([200, 400, 401]).toContain(response.status());
  88  |   });
  89  | });
  90  | 
  91  | test.describe("API Endpoints - Transactions", () => {
  92  |   test("GET /api/transactions - endpoint exists", async ({ page }) => {
  93  |     const response = await page.request.get("/api/transactions");
  94  |     expect([200, 404, 401]).toContain(response.status());
  95  |   });
  96  | 
  97  |   test("POST /api/transactions/manual - should create manual transaction", async ({ page }) => {
  98  |     const response = await page.request.post("/api/transactions/manual", {
  99  |       data: {
  100 |         date: "2024-01-01",
  101 |         description: "Manual Entry",
  102 |         amount: 100,
  103 |         category: "Food & Drink",
  104 |       },
  105 |     });
  106 | 
  107 |     expect([200, 400, 401]).toContain(response.status());
  108 |   });
  109 | 
  110 |   test("PATCH /api/transactions/[id] - should update transaction", async ({ page }) => {
  111 |     const response = await page.request.patch("/api/transactions/test-123", {
  112 |       data: {
  113 |         category: "Updated Category",
  114 |       },
  115 |     });
  116 | 
  117 |     expect([200, 400, 404, 401]).toContain(response.status());
  118 |   });
  119 | 
  120 |   test("DELETE /api/transactions/manual/[id] - should delete manual transaction", async ({ page }) => {
  121 |     const response = await page.request.delete("/api/transactions/manual/test-123");
  122 |     expect([200, 400, 404, 401]).toContain(response.status());
  123 |   });
  124 | });
  125 | 
  126 | test.describe("API Endpoints - Household/Sharing", () => {
  127 |   test("GET /api/household/summary - should return household info", async ({ page }) => {
  128 |     const response = await page.request.get("/api/household/summary");
  129 |     expect([200, 401]).toContain(response.status());
  130 |   });
  131 | 
  132 |   test("GET /api/household/goals - should return household goals", async ({ page }) => {
  133 |     const response = await page.request.get("/api/household/goals");
  134 |     expect([200, 401]).toContain(response.status());
  135 |   });
  136 | 
  137 |   test("POST /api/household/invite - should send invite", async ({ page }) => {
  138 |     const response = await page.request.post("/api/household/invite", {
  139 |       data: {
  140 |         email: "partner@example.com",
  141 |       },
  142 |     });
  143 | 
  144 |     expect([200, 400, 401]).toContain(response.status());
  145 |   });
  146 | 
  147 |   test("POST /api/household/join - should join household", async ({ page }) => {
  148 |     const response = await page.request.post("/api/household/join", {
  149 |       data: {
  150 |         inviteCode: "test-code",
  151 |       },
  152 |     });
  153 | 
  154 |     expect([200, 400, 401]).toContain(response.status());
  155 |   });
  156 | 
  157 |   test("POST /api/household/partner - should update partner info", async ({ page }) => {
  158 |     const response = await page.request.post("/api/household/partner", {
  159 |       data: {
  160 |         name: "Partner Name",
  161 |       },
  162 |     });
  163 | 
  164 |     expect([200, 400, 401]).toContain(response.status());
  165 |   });
  166 | 
  167 |   test("POST /api/household/partner/asset-access - should update asset access", async ({ page }) => {
  168 |     const response = await page.request.post("/api/household/partner/asset-access", {
  169 |       data: {
  170 |         assetId: "test-asset",
  171 |         canAccess: true,
  172 |       },
  173 |     });
  174 | 
  175 |     expect([200, 400, 401]).toContain(response.status());
  176 |   });
```