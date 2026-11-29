# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: household.spec.ts >> Household Sharing Features >> should maintain transaction privacy based on access
- Location: e2e\household.spec.ts:167:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 404, 401]
```

# Test source

```ts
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
  86  |     expect([200, 400, 401]).toContain(response.status());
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
> 170 |     expect([200, 404, 401]).toContain(response.status());
      |                             ^ Error: expect(received).toContain(expected) // indexOf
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
  187 | 
  188 |     if (response.status() === 200) {
  189 |       const data = await response.json();
  190 |       expect(Array.isArray(data) || typeof data === "object").toBe(true);
  191 |     }
  192 |   });
  193 | 
  194 |   test("should allow creating household goals", async ({ page }) => {
  195 |     const response = await page.request.post("/api/household/goals", {
  196 |       data: {
  197 |         name: "Joint Goal",
  198 |         targetAmount: 10000,
  199 |         deadline: "2024-12-31",
  200 |       },
  201 |     });
  202 | 
  203 |     expect([200, 400, 401]).toContain(response.status());
  204 |   });
  205 | 
  206 |   test("should allow updating household goals", async ({ page }) => {
  207 |     const response = await page.request.patch("/api/household/goals/goal-123", {
  208 |       data: {
  209 |         name: "Updated Goal",
  210 |         targetAmount: 15000,
  211 |       },
  212 |     });
  213 | 
  214 |     expect([200, 400, 404, 401]).toContain(response.status());
  215 |   });
  216 | 
  217 |   test("should track household goal progress", async ({ page }) => {
  218 |     const goalsResponse = await page.request.get("/api/household/goals");
  219 | 
  220 |     if (goalsResponse.status() === 200) {
  221 |       const goals = await goalsResponse.json();
  222 |       // If goals exist, they should have progress information
  223 |       if (Array.isArray(goals) && goals.length > 0) {
  224 |         const goal = goals[0];
  225 |         expect(goal).toHaveProperty("targetAmount");
  226 |       }
  227 |     }
  228 |   });
  229 | });
  230 | 
  231 | test.describe("Invite Endpoints", () => {
  232 |   test("should handle getting invite details", async ({ page }) => {
  233 |     const response = await page.request.get("/api/household/invite/test-invite");
  234 |     expect([200, 404, 401]).toContain(response.status());
  235 |   });
  236 | 
  237 |   test("should validate invite before joining", async ({ page }) => {
  238 |     const checkResponse = await page.request.get("/api/household/invite/invalid-code");
  239 |     // Should handle invalid invite gracefully
  240 |     expect([200, 404, 401]).toContain(checkResponse.status());
  241 |   });
  242 | });
  243 | 
  244 | test.describe("Household Data Consistency", () => {
  245 |   test("should ensure household summary matches goals", async ({ page }) => {
  246 |     const summaryResponse = await page.request.get("/api/household/summary");
  247 |     const goalsResponse = await page.request.get("/api/household/goals");
  248 | 
  249 |     if (summaryResponse.status() === 200 && goalsResponse.status() === 200) {
  250 |       const summary = await summaryResponse.json();
  251 |       const goals = await goalsResponse.json();
  252 | 
  253 |       // Both should be valid objects/arrays
  254 |       expect(typeof summary).toBe("object");
  255 |       expect(Array.isArray(goals) || typeof goals === "object").toBe(true);
  256 |     }
  257 |   });
  258 | 
  259 |   test("should handle household updates atomically", async ({ page }) => {
  260 |     // Test that household updates are atomic
  261 |     const updateResponse = await page.request.post("/api/household/partner", {
  262 |       data: {
  263 |         name: "Test Partner",
  264 |       },
  265 |     });
  266 | 
  267 |     // If successful, verify the update
  268 |     if (updateResponse.status() === 200) {
  269 |       const summaryResponse = await page.request.get("/api/household/summary");
  270 |       expect(summaryResponse.status()).toBe(200);
```