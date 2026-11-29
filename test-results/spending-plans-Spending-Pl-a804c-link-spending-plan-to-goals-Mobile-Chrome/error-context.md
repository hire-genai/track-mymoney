# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: spending-plans.spec.ts >> Spending Plan Goals Integration >> should link spending plan to goals
- Location: e2e\spending-plans.spec.ts:96:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 400, 401]
```

# Test source

```ts
  10  |       expect(typeof data).toBe("object");
  11  |     }
  12  |   });
  13  | 
  14  |   test("should handle empty spending plan", async ({ page }) => {
  15  |     const response = await page.request.get("/api/spending-plan");
  16  | 
  17  |     if (response.status() === 200) {
  18  |       const data = await response.json();
  19  |       // Plan might be empty object or have structure
  20  |       expect(data).not.toBeNull();
  21  |     }
  22  |   });
  23  | 
  24  |   test("should update spending plan", async ({ page }) => {
  25  |     const response = await page.request.post("/api/spending-plan", {
  26  |       data: {
  27  |         month: "2024-01",
  28  |         plan: {
  29  |           "Food & Drink": 500,
  30  |           "Transportation": 300,
  31  |           "Utilities": 200,
  32  |         },
  33  |       },
  34  |     });
  35  | 
  36  |     expect([200, 400, 401]).toContain(response.status());
  37  |   });
  38  | 
  39  |   test("should validate month format", async ({ page }) => {
  40  |     const response = await page.request.post("/api/spending-plan", {
  41  |       data: {
  42  |         month: "invalid-month",
  43  |         plan: {},
  44  |       },
  45  |     });
  46  | 
  47  |     // Should validate month format
  48  |     expect([200, 400, 401]).toContain(response.status());
  49  |   });
  50  | 
  51  |   test("should validate plan amounts", async ({ page }) => {
  52  |     const response = await page.request.post("/api/spending-plan", {
  53  |       data: {
  54  |         month: "2024-01",
  55  |         plan: {
  56  |           "Food & Drink": -100, // Invalid negative amount
  57  |         },
  58  |       },
  59  |     });
  60  | 
  61  |     // Should validate amounts
  62  |     expect([200, 400, 401]).toContain(response.status());
  63  |   });
  64  | 
  65  |   test("should handle multiple category budgets", async ({ page }) => {
  66  |     const response = await page.request.post("/api/spending-plan", {
  67  |       data: {
  68  |         month: "2024-01",
  69  |         plan: {
  70  |           "Food & Drink": 500,
  71  |           "Transportation": 300,
  72  |           "Utilities": 200,
  73  |           "Entertainment": 150,
  74  |           "Shopping": 400,
  75  |           "Health & Fitness": 100,
  76  |         },
  77  |       },
  78  |     });
  79  | 
  80  |     expect([200, 400, 401]).toContain(response.status());
  81  |   });
  82  | 
  83  |   test("should clear spending plan", async ({ page }) => {
  84  |     const response = await page.request.post("/api/spending-plan", {
  85  |       data: {
  86  |         month: "2024-01",
  87  |         plan: {},
  88  |       },
  89  |     });
  90  | 
  91  |     expect([200, 400, 401]).toContain(response.status());
  92  |   });
  93  | });
  94  | 
  95  | test.describe("Spending Plan Goals Integration", () => {
  96  |   test("should link spending plan to goals", async ({ page }) => {
  97  |     // Get current goals
  98  |     const goalsResponse = await page.request.get("/api/household/goals");
  99  | 
  100 |     // Update spending plan
  101 |     const planResponse = await page.request.post("/api/spending-plan", {
  102 |       data: {
  103 |         month: "2024-01",
  104 |         plan: {
  105 |           "Food & Drink": 500,
  106 |         },
  107 |       },
  108 |     });
  109 | 
> 110 |     expect([200, 400, 401]).toContain(planResponse.status());
      |                             ^ Error: expect(received).toContain(expected) // indexOf
  111 |   });
  112 | 
  113 |   test("should track spending against plan", async ({ page }) => {
  114 |     // Set plan
  115 |     await page.request.post("/api/spending-plan", {
  116 |       data: {
  117 |         month: "2024-01",
  118 |         plan: {
  119 |           "Food & Drink": 500,
  120 |         },
  121 |       },
  122 |     });
  123 | 
  124 |     // Check if spending is tracked against plan
  125 |     const userDataResponse = await page.request.get("/api/user-data");
  126 |     expect([200, 401]).toContain(userDataResponse.status());
  127 |   });
  128 | 
  129 |   test("should handle plan vs actual comparison", async ({ page }) => {
  130 |     // Both endpoints should work together
  131 |     const planResponse = await page.request.get("/api/spending-plan");
  132 |     const userDataResponse = await page.request.get("/api/user-data");
  133 | 
  134 |     expect([200, 401]).toContain(planResponse.status());
  135 |     expect([200, 401]).toContain(userDataResponse.status());
  136 |   });
  137 | });
  138 | 
  139 | test.describe("Monthly Spending Analysis", () => {
  140 |   test("should analyze spending by month", async ({ page }) => {
  141 |     const response = await page.request.get("/api/user-data");
  142 |     expect([200, 401]).toContain(response.status());
  143 |   });
  144 | 
  145 |   test("should track spending trends", async ({ page }) => {
  146 |     const response = await page.request.get("/api/user-data");
  147 | 
  148 |     if (response.status() === 200) {
  149 |       const data = await response.json();
  150 |       expect(typeof data).toBe("object");
  151 |     }
  152 |   });
  153 | 
  154 |   test("should identify overspending", async ({ page }) => {
  155 |     // Set plan
  156 |     await page.request.post("/api/spending-plan", {
  157 |       data: {
  158 |         month: "2024-01",
  159 |         plan: {
  160 |           "Food & Drink": 500,
  161 |         },
  162 |       },
  163 |     });
  164 | 
  165 |     // Get user data to check for overspending alerts
  166 |     const response = await page.request.get("/api/user-data");
  167 |     expect([200, 401]).toContain(response.status());
  168 |   });
  169 | 
  170 |   test("should suggest budget adjustments", async ({ page }) => {
  171 |     const response = await page.request.get("/api/adviser");
  172 |     expect([200, 401]).toContain(response.status());
  173 |   });
  174 | });
  175 | 
  176 | test.describe("Plan Simulation and Distribution", () => {
  177 |   test("should handle auto-distribution of budget", async ({ page }) => {
  178 |     const response = await page.request.post("/api/spending-plan", {
  179 |       data: {
  180 |         month: "2024-01",
  181 |         plan: {
  182 |           "auto-distribute": true,
  183 |           totalBudget: 2000,
  184 |         },
  185 |       },
  186 |     });
  187 | 
  188 |     expect([200, 400, 401]).toContain(response.status());
  189 |   });
  190 | 
  191 |   test("should handle savings simulation", async ({ page }) => {
  192 |     const response = await page.request.post("/api/spending-plan", {
  193 |       data: {
  194 |         month: "2024-01",
  195 |         plan: {
  196 |           "savings-goal": 500,
  197 |         },
  198 |       },
  199 |     });
  200 | 
  201 |     expect([200, 400, 401]).toContain(response.status());
  202 |   });
  203 | });
  204 | 
  205 | test.describe("Plan History and Comparison", () => {
  206 |   test("should retrieve multiple months plans", async ({ page }) => {
  207 |     // Get plan for January
  208 |     await page.request.get("/api/spending-plan?month=2024-01");
  209 | 
  210 |     // Get plan for February
```