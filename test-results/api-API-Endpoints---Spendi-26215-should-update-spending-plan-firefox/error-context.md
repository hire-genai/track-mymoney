# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: api.spec.ts >> API Endpoints - Spending Plan >> POST /api/spending-plan - should update spending plan
- Location: e2e\api.spec.ts:185:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 400, 401]
```

# Test source

```ts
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
  177 | });
  178 | 
  179 | test.describe("API Endpoints - Spending Plan", () => {
  180 |   test("GET /api/spending-plan - should return spending plan", async ({ page }) => {
  181 |     const response = await page.request.get("/api/spending-plan");
  182 |     expect([200, 401]).toContain(response.status());
  183 |   });
  184 | 
  185 |   test("POST /api/spending-plan - should update spending plan", async ({ page }) => {
  186 |     const response = await page.request.post("/api/spending-plan", {
  187 |       data: {
  188 |         month: "2024-01",
  189 |         plan: {},
  190 |       },
  191 |     });
  192 | 
> 193 |     expect([200, 400, 401]).toContain(response.status());
      |                             ^ Error: expect(received).toContain(expected) // indexOf
  194 |   });
  195 | });
  196 | 
  197 | test.describe("API Endpoints - Assets/Vault", () => {
  198 |   test("GET /api/vault - should return vault items", async ({ page }) => {
  199 |     const response = await page.request.get("/api/vault");
  200 |     expect([200, 401]).toContain(response.status());
  201 |   });
  202 | 
  203 |   test("POST /api/vault - should create vault item", async ({ page }) => {
  204 |     const response = await page.request.post("/api/vault", {
  205 |       data: {
  206 |         label: "Test Asset",
  207 |         value: 1000,
  208 |       },
  209 |     });
  210 | 
  211 |     expect([200, 400, 401]).toContain(response.status());
  212 |   });
  213 | 
  214 |   test("GET /api/assets - should return assets", async ({ page }) => {
  215 |     const response = await page.request.get("/api/assets");
  216 |     expect([200, 401]).toContain(response.status());
  217 |   });
  218 | 
  219 |   test("POST /api/assets - should create asset", async ({ page }) => {
  220 |     const response = await page.request.post("/api/assets", {
  221 |       data: {
  222 |         name: "Test Account",
  223 |         type: "cash",
  224 |         balance: 5000,
  225 |       },
  226 |     });
  227 | 
  228 |     expect([200, 400, 401]).toContain(response.status());
  229 |   });
  230 | });
  231 | 
  232 | test.describe("API Endpoints - Notifications", () => {
  233 |   test("GET /api/notifications - should return notifications", async ({ page }) => {
  234 |     const response = await page.request.get("/api/notifications");
  235 |     expect([200, 401]).toContain(response.status());
  236 | 
  237 |     if (response.status() === 200) {
  238 |       const data = await response.json();
  239 |       expect(Array.isArray(data)).toBe(true);
  240 |     }
  241 |   });
  242 | 
  243 |   test("PATCH /api/notifications/[id] - should update notification", async ({ page }) => {
  244 |     const response = await page.request.patch("/api/notifications/test-123", {
  245 |       data: {
  246 |         read: true,
  247 |       },
  248 |     });
  249 | 
  250 |     expect([200, 400, 404, 401]).toContain(response.status());
  251 |   });
  252 | 
  253 |   test("DELETE /api/notifications/[id] - should delete notification", async ({ page }) => {
  254 |     const response = await page.request.delete("/api/notifications/test-123");
  255 |     expect([200, 400, 404, 401]).toContain(response.status());
  256 |   });
  257 | });
  258 | 
  259 | test.describe("API Endpoints - Billing", () => {
  260 |   test("GET /api/billing/plan - should return billing plan", async ({ page }) => {
  261 |     const response = await page.request.get("/api/billing/plan");
  262 |     expect([200, 401]).toContain(response.status());
  263 |   });
  264 | 
  265 |   test("POST /api/billing/setup - should handle billing setup", async ({ page }) => {
  266 |     const response = await page.request.post("/api/billing/setup", {
  267 |       data: {},
  268 |     });
  269 | 
  270 |     expect([200, 400, 401]).toContain(response.status());
  271 |   });
  272 | 
  273 |   test("POST /api/billing/checkout - should handle checkout", async ({ page }) => {
  274 |     const response = await page.request.post("/api/billing/checkout", {
  275 |       data: {
  276 |         priceId: "price_test",
  277 |       },
  278 |     });
  279 | 
  280 |     expect([200, 400, 401]).toContain(response.status());
  281 |   });
  282 | 
  283 |   test("POST /api/billing/portal - should return billing portal", async ({ page }) => {
  284 |     const response = await page.request.post("/api/billing/portal", {
  285 |       data: {},
  286 |     });
  287 | 
  288 |     expect([200, 400, 401]).toContain(response.status());
  289 |   });
  290 | 
  291 |   test("POST /api/billing/coupon/preview - should preview coupon", async ({ page }) => {
  292 |     const response = await page.request.post("/api/billing/coupon/preview", {
  293 |       data: {
```