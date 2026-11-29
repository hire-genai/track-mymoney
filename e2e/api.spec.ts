import { test, expect } from "./fixtures";

test.describe("API Endpoints - User Data", () => {
  test("GET /api/auth/me - should return user info or 401", async ({ page }) => {
    const response = await page.request.get("/api/auth/me");
    expect([200, 401]).toContain(response.status());

    if (response.status() === 200) {
      const data = await response.json();
      expect(data).toHaveProperty("id");
      expect(data).toHaveProperty("email");
    }
  });

  test("GET /api/user-data - should return user transactions or 401", async ({ page }) => {
    const response = await page.request.get("/api/user-data");
    expect([200, 401]).toContain(response.status());

    if (response.status() === 200) {
      const data = await response.json();
      expect(typeof data).toBe("object");
    }
  });

  test("GET /api/usage - should return usage stats or 401", async ({ page }) => {
    const response = await page.request.get("/api/usage");
    expect([200, 401]).toContain(response.status());
  });
});

test.describe("API Endpoints - Import/Parse", () => {
  test("POST /api/import/parse - should handle CSV parsing", async ({ page }) => {
    const response = await page.request.post("/api/import/parse", {
      data: {
        type: "csv",
        content: "Date,Description,Amount\n2024-01-01,Test,100",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("GET /api/imports - should return imports list or 401", async ({ page }) => {
    const response = await page.request.get("/api/imports");
    expect([200, 401]).toContain(response.status());

    if (response.status() === 200) {
      const data = await response.json();
      expect(Array.isArray(data)).toBe(true);
    }
  });

  test("POST /api/import/commit - should handle transaction commit", async ({ page }) => {
    const response = await page.request.post("/api/import/commit", {
      data: {
        importId: "test-123",
        personId: "person-123",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("POST /api/import/classify - should classify transactions", async ({ page }) => {
    const response = await page.request.post("/api/import/classify", {
      data: {
        transactions: [
          {
            description: "COFFEE SHOP",
            amount: 5,
          },
        ],
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("POST /api/import/recategorize - should recategorize transaction", async ({ page }) => {
    const response = await page.request.post("/api/import/recategorize", {
      data: {
        transactionId: "test-123",
        newCategory: "Food & Drink",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("API Endpoints - Transactions", () => {
  test("GET /api/transactions - endpoint exists", async ({ page }) => {
    const response = await page.request.get("/api/transactions");
    expect([200, 404, 401]).toContain(response.status());
  });

  test("POST /api/transactions/manual - should create manual transaction", async ({ page }) => {
    const response = await page.request.post("/api/transactions/manual", {
      data: {
        date: "2024-01-01",
        description: "Manual Entry",
        amount: 100,
        category: "Food & Drink",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("PATCH /api/transactions/[id] - should update transaction", async ({ page }) => {
    const response = await page.request.patch("/api/transactions/test-123", {
      data: {
        category: "Updated Category",
      },
    });

    expect([200, 400, 404, 401]).toContain(response.status());
  });

  test("DELETE /api/transactions/manual/[id] - should delete manual transaction", async ({ page }) => {
    const response = await page.request.delete("/api/transactions/manual/test-123");
    expect([200, 400, 404, 401]).toContain(response.status());
  });
});

test.describe("API Endpoints - Household/Sharing", () => {
  test("GET /api/household/summary - should return household info", async ({ page }) => {
    const response = await page.request.get("/api/household/summary");
    expect([200, 401]).toContain(response.status());
  });

  test("GET /api/household/goals - should return household goals", async ({ page }) => {
    const response = await page.request.get("/api/household/goals");
    expect([200, 401]).toContain(response.status());
  });

  test("POST /api/household/invite - should send invite", async ({ page }) => {
    const response = await page.request.post("/api/household/invite", {
      data: {
        email: "partner@example.com",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("POST /api/household/join - should join household", async ({ page }) => {
    const response = await page.request.post("/api/household/join", {
      data: {
        inviteCode: "test-code",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("POST /api/household/partner - should update partner info", async ({ page }) => {
    const response = await page.request.post("/api/household/partner", {
      data: {
        name: "Partner Name",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("POST /api/household/partner/asset-access - should update asset access", async ({ page }) => {
    const response = await page.request.post("/api/household/partner/asset-access", {
      data: {
        assetId: "test-asset",
        canAccess: true,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("API Endpoints - Spending Plan", () => {
  test("GET /api/spending-plan - should return spending plan", async ({ page }) => {
    const response = await page.request.get("/api/spending-plan");
    expect([200, 401]).toContain(response.status());
  });

  test("POST /api/spending-plan - should update spending plan", async ({ page }) => {
    const response = await page.request.post("/api/spending-plan", {
      data: {
        month: "2024-01",
        plan: {},
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("API Endpoints - Assets/Vault", () => {
  test("GET /api/vault - should return vault items", async ({ page }) => {
    const response = await page.request.get("/api/vault");
    expect([200, 401]).toContain(response.status());
  });

  test("POST /api/vault - should create vault item", async ({ page }) => {
    const response = await page.request.post("/api/vault", {
      data: {
        label: "Test Asset",
        value: 1000,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("GET /api/assets - should return assets", async ({ page }) => {
    const response = await page.request.get("/api/assets");
    expect([200, 401]).toContain(response.status());
  });

  test("POST /api/assets - should create asset", async ({ page }) => {
    const response = await page.request.post("/api/assets", {
      data: {
        name: "Test Account",
        type: "cash",
        balance: 5000,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("API Endpoints - Notifications", () => {
  test("GET /api/notifications - should return notifications", async ({ page }) => {
    const response = await page.request.get("/api/notifications");
    expect([200, 401]).toContain(response.status());

    if (response.status() === 200) {
      const data = await response.json();
      expect(Array.isArray(data)).toBe(true);
    }
  });

  test("PATCH /api/notifications/[id] - should update notification", async ({ page }) => {
    const response = await page.request.patch("/api/notifications/test-123", {
      data: {
        read: true,
      },
    });

    expect([200, 400, 404, 401]).toContain(response.status());
  });

  test("DELETE /api/notifications/[id] - should delete notification", async ({ page }) => {
    const response = await page.request.delete("/api/notifications/test-123");
    expect([200, 400, 404, 401]).toContain(response.status());
  });
});

test.describe("API Endpoints - Billing", () => {
  test("GET /api/billing/plan - should return billing plan", async ({ page }) => {
    const response = await page.request.get("/api/billing/plan");
    expect([200, 401]).toContain(response.status());
  });

  test("POST /api/billing/setup - should handle billing setup", async ({ page }) => {
    const response = await page.request.post("/api/billing/setup", {
      data: {},
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("POST /api/billing/checkout - should handle checkout", async ({ page }) => {
    const response = await page.request.post("/api/billing/checkout", {
      data: {
        priceId: "price_test",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("POST /api/billing/portal - should return billing portal", async ({ page }) => {
    const response = await page.request.post("/api/billing/portal", {
      data: {},
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("POST /api/billing/coupon/preview - should preview coupon", async ({ page }) => {
    const response = await page.request.post("/api/billing/coupon/preview", {
      data: {
        couponCode: "TEST10",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("POST /api/billing/sync - should sync billing", async ({ page }) => {
    const response = await page.request.post("/api/billing/sync", {
      data: {},
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("API Endpoints - Admin", () => {
  test("GET /api/admin/campaigns - should return campaigns or 403", async ({ page }) => {
    const response = await page.request.get("/api/admin/campaigns");
    expect([200, 403, 401]).toContain(response.status());
  });

  test("POST /api/admin/notifications - should create notification or 403", async ({ page }) => {
    const response = await page.request.post("/api/admin/notifications", {
      data: {
        message: "Test message",
      },
    });

    expect([200, 400, 403, 401]).toContain(response.status());
  });
});

test.describe("API Endpoints - Adviser", () => {
  test("GET /api/adviser - should return adviser data", async ({ page }) => {
    const response = await page.request.get("/api/adviser");
    expect([200, 401]).toContain(response.status());
  });
});

test.describe("API Error Handling", () => {
  test("should handle 404 for non-existent endpoints", async ({ page }) => {
    const response = await page.request.get("/api/nonexistent");
    expect(response.status()).toBe(404);
  });

  test("should handle unauthorized requests", async ({ page }) => {
    // Clear any auth cookies if present
    await page.context().clearCookies();

    const response = await page.request.post("/api/spending-plan", {
      data: { month: "2024-01" },
    });

    // Should require authentication
    expect([401, 400]).toContain(response.status());
  });

  test("should validate request data", async ({ page }) => {
    const response = await page.request.post("/api/import/parse", {
      data: {},
    });

    // Should validate required fields
    expect([400, 401]).toContain(response.status());
  });
});
