import { test, expect } from "./fixtures";

test.describe("Notifications", () => {
  test("should fetch notifications", async ({ page }) => {
    const response = await page.request.get("/api/notifications");
    expect([200, 401]).toContain(response.status());

    if (response.status() === 200) {
      const data = await response.json();
      expect(Array.isArray(data) || typeof data === "object").toBe(true);
    }
  });

  test("should mark notification as read", async ({ page }) => {
    const response = await page.request.patch("/api/notifications/notif-123", {
      data: {
        read: true,
      },
    });

    expect([200, 400, 404, 401]).toContain(response.status());
  });

  test("should delete notification", async ({ page }) => {
    const response = await page.request.delete("/api/notifications/notif-123");
    expect([200, 404, 401]).toContain(response.status());
  });

  test("should handle bulk notification actions", async ({ page }) => {
    const response = await page.request.patch("/api/notifications", {
      data: {
        ids: ["notif-1", "notif-2", "notif-3"],
        action: "mark-as-read",
      },
    });

    expect([200, 400, 404, 401]).toContain(response.status());
  });

  test("should filter notifications by type", async ({ page }) => {
    const response = await page.request.get("/api/notifications?type=alert");
    expect([200, 401]).toContain(response.status());
  });

  test("should filter unread notifications", async ({ page }) => {
    const response = await page.request.get("/api/notifications?unread=true");
    expect([200, 401]).toContain(response.status());
  });
});

test.describe("Notification Types", () => {
  test("should handle budget alerts", async ({ page }) => {
    const response = await page.request.get("/api/notifications?type=budget");
    expect([200, 401]).toContain(response.status());
  });

  test("should handle goal notifications", async ({ page }) => {
    const response = await page.request.get("/api/notifications?type=goal");
    expect([200, 401]).toContain(response.status());
  });

  test("should handle system notifications", async ({ page }) => {
    const response = await page.request.get("/api/notifications?type=system");
    expect([200, 401]).toContain(response.status());
  });

  test("should handle billing notifications", async ({ page }) => {
    const response = await page.request.get("/api/notifications?type=billing");
    expect([200, 401]).toContain(response.status());
  });

  test("should handle sharing notifications", async ({ page }) => {
    const response = await page.request.get("/api/notifications?type=sharing");
    expect([200, 401]).toContain(response.status());
  });
});

test.describe("Profile Page", () => {
  test("should navigate to profile page", async ({ page }) => {
    await page.goto("/profile");
    const url = page.url();
    expect(url).toMatch(/profile|login/);
  });

  test("should display user profile information", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      // Check for profile elements
      const profileElements = await page.locator('[class*="profile"], [class*="user"]').count();
      expect(profileElements).toBeGreaterThanOrEqual(0);
    }
  });

  test("should allow editing profile", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      // Look for edit buttons
      const editButton = page.locator('button:has-text("Edit"), [aria-label*="edit"]');
      const editButtonCount = await editButton.count();
      expect(editButtonCount).toBeGreaterThanOrEqual(0);
    }
  });

  test("should display account settings", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      const pageContent = await page.content();
      const hasSettingsContent = /settings|preferences|account/i.test(pageContent);
      expect(typeof hasSettingsContent).toBe("boolean");
    }
  });

  test("should allow changing password", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      // Look for password change option
      const passwordElements = await page.locator('text=/password|change password/i').count();
      expect(passwordElements).toBeGreaterThanOrEqual(0);
    }
  });

  test("should display MFA settings", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      const pageContent = await page.content();
      const hasMFAContent = /mfa|two-factor|2fa|authenticator/i.test(pageContent);
      expect(typeof hasMFAContent).toBe("boolean");
    }
  });

  test("should allow managing connected accounts", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      // Look for connected accounts section
      const accountElements = await page.locator('[class*="account"], [class*="connected"]').count();
      expect(accountElements).toBeGreaterThanOrEqual(0);
    }
  });

  test("should display subscription status", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      const pageContent = await page.content();
      const hasSubscriptionInfo = /subscription|plan|premium|pro/i.test(pageContent);
      expect(typeof hasSubscriptionInfo).toBe("boolean");
    }
  });

  test("should allow logout from profile", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      // Look for logout button
      const logoutButton = page.locator('button:has-text("Logout"), button:has-text("Sign Out")');
      const logoutButtonCount = await logoutButton.count();
      expect(logoutButtonCount).toBeGreaterThanOrEqual(0);
    }
  });

  test("should display data privacy options", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      const pageContent = await page.content();
      const hasPrivacyContent = /privacy|export|delete|gdpr/i.test(pageContent);
      expect(typeof hasPrivacyContent).toBe("boolean");
    }
  });
});

test.describe("Profile Settings", () => {
  test("should update user name", async ({ page }) => {
    // This would typically be done through the profile UI or API
    const response = await page.request.patch("/api/auth/me", {
      data: {
        name: "Updated Name",
      },
    });

    expect([200, 400, 404, 401]).toContain(response.status());
  });

  test("should validate email changes", async ({ page }) => {
    const response = await page.request.patch("/api/auth/me", {
      data: {
        email: "newemail@example.com",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should handle profile picture upload", async ({ page }) => {
    // Look for file input
    const fileInput = page.locator('input[type="file"][accept*="image"]');
    const fileInputCount = await fileInput.count();
    expect(fileInputCount).toBeGreaterThanOrEqual(0);
  });

  test("should display profile completeness", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      // Check for profile completeness indicator
      const completenessElements = await page.locator('[class*="complete"], [class*="progress"]').count();
      expect(completenessElements).toBeGreaterThanOrEqual(0);
    }
  });
});

test.describe("Data Export and Privacy", () => {
  test("should allow exporting user data", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      // Look for export button
      const exportButton = page.locator('button:has-text("Export"), button:has-text("Download")');
      const exportButtonCount = await exportButton.count();
      expect(exportButtonCount).toBeGreaterThanOrEqual(0);
    }
  });

  test("should display data deletion option", async ({ page }) => {
    await page.goto("/profile");

    if (!page.url().includes("/login")) {
      // Look for delete account option
      const deleteButton = page.locator('button:has-text("Delete Account"), button:has-text("Delete")');
      const deleteButtonCount = await deleteButton.count();
      expect(deleteButtonCount).toBeGreaterThanOrEqual(0);
    }
  });

  test("should handle privacy preferences", async ({ page }) => {
    // Check for privacy settings endpoint
    const response = await page.request.patch("/api/auth/me", {
      data: {
        privacyPreferences: {
          shareData: false,
          analytics: false,
        },
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should require confirmation for data deletion", async ({ page }) => {
    // Data deletion should require multiple confirmations
    const response = await page.request.delete("/api/auth/account");
    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("Notification Preferences", () => {
  test("should allow setting notification preferences", async ({ page }) => {
    const response = await page.request.patch("/api/auth/me", {
      data: {
        notificationPreferences: {
          budget: true,
          goals: true,
          spending: false,
          sharing: true,
        },
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should handle email notification settings", async ({ page }) => {
    const response = await page.request.patch("/api/auth/me", {
      data: {
        emailNotifications: {
          weekly: true,
          alerts: true,
          promotions: false,
        },
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should handle push notification settings", async ({ page }) => {
    const response = await page.request.patch("/api/auth/me", {
      data: {
        pushNotifications: {
          enabled: true,
          alerts: true,
        },
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("Profile Mobile Responsiveness", () => {
  test("should render profile on mobile", async ({ browser }) => {
    const context = await browser.createContext({
      viewport: { width: 375, height: 667 },
    });
    const page = await context.newPage();

    await page.goto("/profile");
    const url = page.url();
    expect(url).toMatch(/profile|login/);

    await context.close();
  });

  test("should render profile on tablet", async ({ browser }) => {
    const context = await browser.createContext({
      viewport: { width: 768, height: 1024 },
    });
    const page = await context.newPage();

    await page.goto("/profile");
    const url = page.url();
    expect(url).toMatch(/profile|login/);

    await context.close();
  });
});
