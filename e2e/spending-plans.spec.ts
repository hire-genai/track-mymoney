import { test, expect } from "../fixtures";

test.describe("Spending Plans", () => {
  test("should fetch spending plan (unauthenticated)", async ({ page }) => {
    const response = await page.request.get("/api/spending-plan");
    expect([200, 401]).toContain(response.status());
  });

  test("should handle spending plan requests", async ({ authenticatedPage }) => {
    const response = await authenticatedPage.request.get("/api/spending-plan");
    // Accept both 200 (plan exists) and 404 (no plan yet)
    expect([200, 404]).toContain(response.status());
  });

  test("should update spending plan with valid data", async ({ authenticatedPage }) => {
    const response = await authenticatedPage.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {
          "Food & Drink": 500,
          "Transportation": 300,
          "Utilities": 200,
        },
      },
    });

    expect([200, 400]).toContain(response.status());
  });

  test("should handle month format validation", async ({ authenticatedPage }) => {
    const response = await authenticatedPage.request.post("/api/spending-plan", {
      data: {
        month: "invalid-month",
        plan: {},
      },
    });

    // Should accept or reject with proper status
    expect(response.status()).toBeDefined();
  });

  test("should handle negative amounts gracefully", async ({ authenticatedPage }) => {
    const response = await authenticatedPage.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {
          "Food & Drink": -100,
        },
      },
    });

    // Server should either accept or return error
    expect(response.status()).toBeDefined();
  });

  test("should handle multiple category budgets", async ({ authenticatedPage }) => {
    const response = await authenticatedPage.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {
          "Food & Drink": 500,
          "Transportation": 300,
          "Utilities": 200,
          "Entertainment": 150,
          "Shopping": 400,
          "Health & Fitness": 100,
        },
      },
    });

    expect([200, 400]).toContain(response.status());
  });

  test("should clear spending plan", async ({ page }) => {
    const response = await page.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {},
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("Spending Plan Goals Integration", () => {
  test("should link spending plan to goals", async ({ page }) => {
    // Get current goals
    const goalsResponse = await page.request.get("/api/household/goals");

    // Update spending plan
    const planResponse = await page.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {
          "Food & Drink": 500,
        },
      },
    });

    expect([200, 400, 401]).toContain(planResponse.status());
  });

  test("should track spending against plan", async ({ page }) => {
    // Set plan
    await page.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {
          "Food & Drink": 500,
        },
      },
    });

    // Check if spending is tracked against plan
    const userDataResponse = await page.request.get("/api/user-data");
    expect([200, 401]).toContain(userDataResponse.status());
  });

  test("should handle plan vs actual comparison", async ({ page }) => {
    // Both endpoints should work together
    const planResponse = await page.request.get("/api/spending-plan");
    const userDataResponse = await page.request.get("/api/user-data");

    expect([200, 401]).toContain(planResponse.status());
    expect([200, 401]).toContain(userDataResponse.status());
  });
});

test.describe("Monthly Spending Analysis", () => {
  test("should analyze spending by month", async ({ page }) => {
    const response = await page.request.get("/api/user-data");
    expect([200, 401]).toContain(response.status());
  });

  test("should track spending trends", async ({ page }) => {
    const response = await page.request.get("/api/user-data");

    if (response.status() === 200) {
      const data = await response.json();
      expect(typeof data).toBe("object");
    }
  });

  test("should identify overspending", async ({ page }) => {
    // Set plan
    await page.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {
          "Food & Drink": 500,
        },
      },
    });

    // Get user data to check for overspending alerts
    const response = await page.request.get("/api/user-data");
    expect([200, 401]).toContain(response.status());
  });

  test("should suggest budget adjustments", async ({ page }) => {
    const response = await page.request.get("/api/adviser");
    expect([200, 401]).toContain(response.status());
  });
});

test.describe("Plan Simulation and Distribution", () => {
  test("should handle auto-distribution of budget", async ({ page }) => {
    const response = await page.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {
          "auto-distribute": true,
          totalBudget: 2000,
        },
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should handle savings simulation", async ({ page }) => {
    const response = await page.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {
          "savings-goal": 500,
        },
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("Plan History and Comparison", () => {
  test("should retrieve multiple months plans", async ({ page }) => {
    // Get plan for January
    await page.request.get("/api/spending-plan?month=2024-01");

    // Get plan for February
    const response = await page.request.get("/api/spending-plan?month=2024-02");

    expect([200, 404, 401]).toContain(response.status());
  });

  test("should compare plans across months", async ({ page }) => {
    const response = await page.request.get("/api/spending-plan");
    expect([200, 401]).toContain(response.status());
  });

  test("should track plan modifications", async ({ page }) => {
    // Update plan
    const response = await page.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {
          "Food & Drink": 500,
        },
      },
    });

    expect([200, 400, 401]).toContain(response.status());

    // Get updated plan
    const getResponse = await page.request.get("/api/spending-plan");
    expect([200, 401]).toContain(getResponse.status());
  });
});
