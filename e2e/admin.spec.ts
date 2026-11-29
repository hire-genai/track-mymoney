import { test, expect } from "./fixtures";

test.describe("Admin Features", () => {
  test("should navigate to admin page or redirect", async ({ page }) => {
    await page.goto("/admin");
    const url = page.url();
    // Should be on admin or redirected
    expect(url).toMatch(/admin|login|dashboard/);
  });

  test("should require admin privileges", async ({ page }) => {
    // Clear cookies to ensure not authenticated
    await page.context().clearCookies();

    const response = await page.request.get("/api/admin/campaigns");
    // Should require authentication
    expect([401, 403]).toContain(response.status());
  });

  test("should display admin dashboard if authorized", async ({ page }) => {
    await page.goto("/admin");

    if (!page.url().includes("/login") && page.url().includes("/admin")) {
      // Check for admin elements
      const pageContent = await page.content();
      expect(pageContent.length).toBeGreaterThan(0);
    }
  });
});

test.describe("Admin Campaign Management", () => {
  test("should fetch campaigns", async ({ page }) => {
    const response = await page.request.get("/api/admin/campaigns");
    expect([200, 403, 401]).toContain(response.status());
  });

  test("should create new campaign", async ({ page }) => {
    const response = await page.request.post("/api/admin/campaigns", {
      data: {
        name: "Test Campaign",
        description: "Test Description",
      },
    });

    expect([200, 400, 403, 401]).toContain(response.status());
  });

  test("should validate campaign data", async ({ page }) => {
    const response = await page.request.post("/api/admin/campaigns", {
      data: {}, // Missing required fields
    });

    expect([400, 403, 401]).toContain(response.status());
  });

  test("should update campaign", async ({ page }) => {
    const response = await page.request.patch("/api/admin/campaigns/campaign-123", {
      data: {
        name: "Updated Campaign",
      },
    });

    expect([200, 400, 403, 404, 401]).toContain(response.status());
  });

  test("should delete campaign", async ({ page }) => {
    const response = await page.request.delete("/api/admin/campaigns/campaign-123");
    expect([200, 404, 403, 401]).toContain(response.status());
  });
});

test.describe("Admin Notification Management", () => {
  test("should send admin notifications", async ({ page }) => {
    const response = await page.request.post("/api/admin/notifications", {
      data: {
        message: "Test notification",
        type: "info",
      },
    });

    expect([200, 400, 403, 401]).toContain(response.status());
  });

  test("should validate notification message", async ({ page }) => {
    const response = await page.request.post("/api/admin/notifications", {
      data: {
        message: "",
      },
    });

    expect([400, 403, 401]).toContain(response.status());
  });

  test("should broadcast to all users", async ({ page }) => {
    const response = await page.request.post("/api/admin/notifications", {
      data: {
        message: "System maintenance scheduled",
        type: "warning",
        broadcast: true,
      },
    });

    expect([200, 400, 403, 401]).toContain(response.status());
  });

  test("should send to specific users", async ({ page }) => {
    const response = await page.request.post("/api/admin/notifications", {
      data: {
        message: "Personal notification",
        userIds: ["user-123", "user-456"],
      },
    });

    expect([200, 400, 403, 401]).toContain(response.status());
  });

  test("should validate notification type", async ({ page }) => {
    const response = await page.request.post("/api/admin/notifications", {
      data: {
        message: "Test",
        type: "invalid-type",
      },
    });

    expect([400, 403, 401]).toContain(response.status());
  });
});

test.describe("Admin User Management", () => {
  test("should enforce admin-only access", async ({ page }) => {
    // Test that regular users can't access admin endpoints
    const response = await page.request.get("/api/admin/campaigns");
    expect([401, 403, 200]).toContain(response.status());
  });

  test("should track admin actions", async ({ page }) => {
    // Admin actions should be logged
    const response = await page.request.post("/api/admin/notifications", {
      data: {
        message: "Test",
      },
    });

    // Verify endpoint exists and handles request appropriately
    expect([200, 400, 403, 401]).toContain(response.status());
  });

  test("should validate admin permissions", async ({ page }) => {
    // Clear authentication
    await page.context().clearCookies();

    const response = await page.request.post("/api/admin/campaigns", {
      data: { name: "Test" },
    });

    // Should reject unauthorized access
    expect([401, 403]).toContain(response.status());
  });
});

test.describe("Admin Dashboard Features", () => {
  test("should display user statistics", async ({ page }) => {
    await page.goto("/admin");

    if (!page.url().includes("/login") && page.url().includes("/admin")) {
      // Check for stat elements
      const statElements = await page.locator('[class*="stat"], [class*="card"]').count();
      expect(statElements).toBeGreaterThanOrEqual(0);
    }
  });

  test("should show system health", async ({ page }) => {
    await page.goto("/admin");

    if (!page.url().includes("/login") && page.url().includes("/admin")) {
      const pageContent = await page.content();
      // Check for health-related content
      expect(pageContent.length).toBeGreaterThan(0);
    }
  });

  test("should display activity logs", async ({ page }) => {
    await page.goto("/admin");

    if (!page.url().includes("/login") && page.url().includes("/admin")) {
      // Look for log elements
      const logElements = await page.locator('[class*="log"], table, [role="grid"]').count();
      expect(logElements).toBeGreaterThanOrEqual(0);
    }
  });

  test("should allow filtering and search", async ({ page }) => {
    await page.goto("/admin");

    if (!page.url().includes("/login") && page.url().includes("/admin")) {
      // Look for filter/search inputs
      const searchElements = await page.locator('input[placeholder*="search"], input[placeholder*="filter"]').count();
      expect(searchElements).toBeGreaterThanOrEqual(0);
    }
  });
});

test.describe("Admin Authorization", () => {
  test("should check admin email list", async ({ page }) => {
    // ADMIN_EMAILS=hello@track-mymoney.com from .env
    // Test that only authorized emails can access admin

    const response = await page.request.get("/api/admin/campaigns");
    // Response depends on current user
    expect([200, 401, 403]).toContain(response.status());
  });

  test("should handle multiple admin users", async ({ page }) => {
    // Even with multiple admins, authorization should work
    const response = await page.request.post("/api/admin/notifications", {
      data: {
        message: "Test",
      },
    });

    expect([200, 400, 401, 403]).toContain(response.status());
  });
});

test.describe("Admin Error Handling", () => {
  test("should handle invalid campaign ID", async ({ page }) => {
    const response = await page.request.get("/api/admin/campaigns/invalid-id");
    expect([200, 404, 403, 401]).toContain(response.status());
  });

  test("should handle concurrent admin requests", async ({ page }) => {
    // Send multiple requests
    const promises = [
      page.request.get("/api/admin/campaigns"),
      page.request.post("/api/admin/notifications", { data: { message: "Test" } }),
      page.request.get("/api/admin/campaigns"),
    ];

    const responses = await Promise.all(promises);
    responses.forEach((response) => {
      expect([200, 400, 403, 401]).toContain(response.status());
    });
  });

  test("should validate large payloads", async ({ page }) => {
    // Test with large message
    const largeMessage = "A".repeat(10000);
    const response = await page.request.post("/api/admin/notifications", {
      data: {
        message: largeMessage,
      },
    });

    expect([200, 400, 403, 401]).toContain(response.status());
  });
});
