# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: imports-and-adviser.spec.ts >> Transaction Classification >> should handle AI categorization
- Location: e2e\imports-and-adviser.spec.ts:102:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 400, 401]
```

# Test source

```ts
  14  |       const pageContent = await page.content();
  15  |       const hasInstructions = /upload|select|import|csv|pdf/i.test(pageContent);
  16  |       expect(typeof hasInstructions).toBe("boolean");
  17  |     }
  18  |   });
  19  | 
  20  |   test("should handle file upload", async ({ page }) => {
  21  |     // Check if file input exists
  22  |     const fileInput = page.locator('input[type="file"]');
  23  |     const fileInputCount = await fileInput.count();
  24  |     expect(fileInputCount).toBeGreaterThanOrEqual(0);
  25  |   });
  26  | 
  27  |   test("should validate file type", async ({ page }) => {
  28  |     const response = await page.request.post("/api/import/parse", {
  29  |       data: {
  30  |         type: "pdf",
  31  |         content: "Invalid PDF content",
  32  |       },
  33  |     });
  34  | 
  35  |     expect([200, 400, 401]).toContain(response.status());
  36  |   });
  37  | 
  38  |   test("should handle CSV parsing", async ({ page }) => {
  39  |     const response = await page.request.post("/api/import/parse", {
  40  |       data: {
  41  |         type: "csv",
  42  |         content: "Date,Description,Amount\n2024-01-01,Test,100",
  43  |       },
  44  |     });
  45  | 
  46  |     expect([200, 400, 401]).toContain(response.status());
  47  |   });
  48  | 
  49  |   test("should fetch import history", async ({ page }) => {
  50  |     const response = await page.request.get("/api/imports");
  51  |     expect([200, 401]).toContain(response.status());
  52  | 
  53  |     if (response.status() === 200) {
  54  |       const data = await response.json();
  55  |       expect(Array.isArray(data) || typeof data === "object").toBe(true);
  56  |     }
  57  |   });
  58  | 
  59  |   test("should get import details", async ({ page }) => {
  60  |     const response = await page.request.get("/api/imports/import-123");
  61  |     expect([200, 404, 401]).toContain(response.status());
  62  |   });
  63  | 
  64  |   test("should handle unparsed transactions", async ({ page }) => {
  65  |     const response = await page.request.get("/api/imports/import-123/unparsed/0");
  66  |     expect([200, 404, 401]).toContain(response.status());
  67  |   });
  68  | 
  69  |   test("should allow person selection during import", async ({ page }) => {
  70  |     // Look for person/account selector
  71  |     const selectElements = await page.locator("select, [role='combobox']").count();
  72  |     expect(selectElements).toBeGreaterThanOrEqual(0);
  73  |   });
  74  | 
  75  |   test("should allow category assignment", async ({ page }) => {
  76  |     // Look for category selectors
  77  |     const categoryElements = await page.locator('[class*="category"], select').count();
  78  |     expect(categoryElements).toBeGreaterThanOrEqual(0);
  79  |   });
  80  | });
  81  | 
  82  | test.describe("Transaction Classification", () => {
  83  |   test("should classify transactions", async ({ page }) => {
  84  |     const response = await page.request.post("/api/import/classify", {
  85  |       data: {
  86  |         transactions: [
  87  |           {
  88  |             description: "COFFEE SHOP",
  89  |             amount: 5,
  90  |           },
  91  |           {
  92  |             description: "AMAZON.COM",
  93  |             amount: 50,
  94  |           },
  95  |         ],
  96  |       },
  97  |     });
  98  | 
  99  |     expect([200, 400, 401]).toContain(response.status());
  100 |   });
  101 | 
  102 |   test("should handle AI categorization", async ({ page }) => {
  103 |     const response = await page.request.post("/api/import/classify", {
  104 |       data: {
  105 |         transactions: [
  106 |           {
  107 |             description: "HOTEL BOOKING",
  108 |             amount: 200,
  109 |           },
  110 |         ],
  111 |       },
  112 |     });
  113 | 
> 114 |     expect([200, 400, 401]).toContain(response.status());
      |                             ^ Error: expect(received).toContain(expected) // indexOf
  115 |   });
  116 | 
  117 |   test("should allow manual recategorization", async ({ page }) => {
  118 |     const response = await page.request.post("/api/import/recategorize", {
  119 |       data: {
  120 |         transactionId: "tx-123",
  121 |         newCategory: "Travel",
  122 |       },
  123 |     });
  124 | 
  125 |     expect([200, 400, 401]).toContain(response.status());
  126 |   });
  127 | 
  128 |   test("should validate category names", async ({ page }) => {
  129 |     const response = await page.request.post("/api/import/recategorize", {
  130 |       data: {
  131 |         transactionId: "tx-123",
  132 |         newCategory: "Invalid-Category",
  133 |       },
  134 |     });
  135 | 
  136 |     expect([200, 400, 401]).toContain(response.status());
  137 |   });
  138 | 
  139 |   test("should handle bulk recategorization", async ({ page }) => {
  140 |     const response = await page.request.post("/api/import/recategorize", {
  141 |       data: {
  142 |         transactionIds: ["tx-1", "tx-2", "tx-3"],
  143 |         newCategory: "Food & Drink",
  144 |       },
  145 |     });
  146 | 
  147 |     expect([200, 400, 401]).toContain(response.status());
  148 |   });
  149 | });
  150 | 
  151 | test.describe("Import Commit", () => {
  152 |   test("should commit import to database", async ({ page }) => {
  153 |     const response = await page.request.post("/api/import/commit", {
  154 |       data: {
  155 |         importId: "import-123",
  156 |         personId: "person-123",
  157 |       },
  158 |     });
  159 | 
  160 |     expect([200, 400, 401]).toContain(response.status());
  161 |   });
  162 | 
  163 |   test("should validate import data before commit", async ({ page }) => {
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
```