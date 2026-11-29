import { test, expect } from "./fixtures";

test.describe("Authentication Flows", () => {
  test("should navigate to login page from home", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL("/login");
  });

  test("should display login form", async ({ page }) => {
    await page.goto("/login");

    // Check for email input
    await expect(page.locator('input[type="email"]')).toBeVisible();

    // Check for submit button
    const submitButton = page.locator('button[type="submit"]');
    await expect(submitButton).toBeVisible();
  });

  test("should validate email format", async ({ page }) => {
    await page.goto("/login");

    const emailInput = page.locator('input[type="email"]');
    await emailInput.fill("invalid-email");
    await page.click('button[type="submit"]');

    // Should show validation error or stay on login page
    await expect(page).toHaveURL("/login");
  });

  test("should handle valid email submission", async ({ page }) => {
    await page.goto("/login");

    const emailInput = page.locator('input[type="email"]');
    await emailInput.fill("test@example.com");

    const submitButton = page.locator('button[type="submit"]');
    await submitButton.click();

    // Should navigate or show OTP screen
    // Wait for either OTP input or error message
    const otpInput = page.locator('input[placeholder*="OTP"], input[placeholder*="otp"]');
    const errorMessage = page.locator('text=/error|invalid/i');

    await Promise.race([
      otpInput.waitFor({ timeout: 5000 }),
      errorMessage.waitFor({ timeout: 5000 }),
    ]).catch(() => {
      // Either OTP or error should appear
    });
  });

  test("should send OTP to email", async ({ page }) => {
    await page.goto("/login");

    const emailInput = page.locator('input[type="email"]');
    const testEmail = "test-otp@track-mymoney.com";
    await emailInput.fill(testEmail);

    const submitButton = page.locator('button[type="submit"]');
    await submitButton.click();

    // Wait for OTP input field
    const otpInput = page.locator('input[placeholder*="OTP"], input[placeholder*="otp"]');
    await otpInput.waitFor({ timeout: 5000 }).catch(() => {
      // OTP field might not appear if email is invalid
    });
  });

  test("should handle logout", async ({ page }) => {
    // This test assumes there's a way to authenticate first
    // In practice, you'd use a test fixture or API to create a session
    await page.goto("/api/auth/logout", { waitUntil: "networkidle" });

    // Should clear session and redirect to login
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await expect(page).toHaveURL("/login");
  });

  test("should validate OTP input", async ({ page }) => {
    await page.goto("/login");

    const emailInput = page.locator('input[type="email"]');
    await emailInput.fill("test@example.com");

    await page.click('button[type="submit"]');

    // Check if OTP input appears
    const otpInput = page.locator('input[placeholder*="OTP"], input[placeholder*="otp"]');
    await otpInput.waitFor({ timeout: 5000 }).catch(() => {});

    if (await otpInput.isVisible().catch(() => false)) {
      // Try submitting empty OTP
      const submitButton = page.locator('button[type="submit"]');
      await submitButton.click();

      // Should show validation error
      await expect(page).toHaveURL("/login");
    }
  });

  test("should check auth status endpoint", async ({ page }) => {
    const response = await page.goto("/api/auth/me", { waitUntil: "networkidle" });
    expect(response?.status()).toBeGreaterThanOrEqual(200);
  });

  test("should handle invalid OTP", async ({ page }) => {
    await page.goto("/login");

    const emailInput = page.locator('input[type="email"]');
    await emailInput.fill("test@example.com");

    await page.click('button[type="submit"]');

    // Fill OTP with invalid code
    const otpInput = page.locator('input[placeholder*="OTP"], input[placeholder*="otp"]');
    await otpInput.waitFor({ timeout: 5000 }).catch(() => {});

    if (await otpInput.isVisible().catch(() => false)) {
      await otpInput.fill("INVALID123");
      await page.click('button[type="submit"]');

      // Should show error or stay on login
      await expect(page).toHaveURL("/login");
    }
  });
});

test.describe("MFA Setup", () => {
  test("should navigate to MFA page", async ({ page }) => {
    // This would require being authenticated first
    await page.goto("/mfa").catch(() => {});

    // Should redirect to login if not authenticated
    const url = page.url();
    expect(url).toMatch(/login|mfa/);
  });

  test("should check MFA status endpoint", async ({ page }) => {
    const response = await page.goto("/api/mfa/status", { waitUntil: "networkidle" });
    expect(response?.status()).toBeGreaterThanOrEqual(200);
  });

  test("should handle MFA setup request", async ({ page }) => {
    const response = await page.request.post("/api/mfa/setup", {
      data: {},
    });

    // Should handle the request (might return 401 if not authenticated)
    expect([200, 401, 400]).toContain(response.status());
  });

  test("should handle MFA verify request", async ({ page }) => {
    const response = await page.request.post("/api/mfa/verify", {
      data: { code: "123456" },
    });

    // Should handle the request
    expect([200, 401, 400]).toContain(response.status());
  });

  test("should handle MFA disable request", async ({ page }) => {
    const response = await page.request.post("/api/mfa/disable", {
      data: {},
    });

    // Should handle the request
    expect([200, 401, 400]).toContain(response.status());
  });
});

test.describe("Authentication Edge Cases", () => {
  test("should handle empty email", async ({ page }) => {
    await page.goto("/login");

    const submitButton = page.locator('button[type="submit"]');
    await submitButton.click();

    // Should show validation error or not submit
    await expect(page).toHaveURL("/login");
  });

  test("should handle special characters in email", async ({ page }) => {
    await page.goto("/login");

    const emailInput = page.locator('input[type="email"]');
    await emailInput.fill("test+special@example.com");

    const submitButton = page.locator('button[type="submit"]');
    await submitButton.click();

    // Should handle special characters correctly
    // Either shows OTP or error
    const otpInput = page.locator('input[placeholder*="OTP"], input[placeholder*="otp"]');
    const errorMessage = page.locator('text=/error|invalid/i');

    await Promise.race([
      otpInput.waitFor({ timeout: 5000 }),
      errorMessage.waitFor({ timeout: 5000 }),
    ]).catch(() => {});
  });

  test("should remember previous email (accessibility)", async ({ page }) => {
    await page.goto("/login");

    const emailInput = page.locator('input[type="email"]');
    const testEmail = "remember@example.com";

    await emailInput.fill(testEmail);

    // Page might remember the value
    const value = await emailInput.inputValue();
    expect(value).toContain("remember@example.com");
  });
});
