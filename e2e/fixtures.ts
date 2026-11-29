import { test as base, expect } from "@playwright/test";
import type { Page, APIRequestContext } from "@playwright/test";

async function authenticateUser(
  page: Page,
  context: APIRequestContext,
  email: string,
): Promise<void> {
  const baseURL = "http://localhost:3000";

  try {
    // Step 1: Send OTP
    const otpRes = await context.post(`${baseURL}/api/auth/send-otp`, {
      data: { email },
    });

    if (!otpRes.ok) {
      console.warn(`Failed to send OTP: ${otpRes.status()}`);
      return;
    }

    const otpData = (await otpRes.json()) as { devCode?: string };
    const code = otpData.devCode || "TESTCODE1234567890";

    // Step 2: Verify OTP (and create/login user)
    const verifyRes = await context.post(`${baseURL}/api/auth/verify-otp`, {
      data: {
        email,
        code,
        name: email.split("@")[0],
      },
    });

    if (!verifyRes.ok) {
      console.warn(`OTP verification failed: ${verifyRes.status()}`);
      return;
    }

    // Extract cookies from the response and set them in the page
    const setCookieHeaders = verifyRes.headers()["set-cookie"];
    if (setCookieHeaders) {
      await page.context().addCookies(
        setCookieHeaders.split(",").map((cookie) => {
          const [nameValue] = cookie.split(";");
          const [name, value] = nameValue.split("=");
          return {
            name: name.trim(),
            value: value.trim(),
            url: baseURL,
          };
        }),
      );
    }
  } catch (error) {
    console.warn(`Authentication setup failed for ${email}:`, error);
  }
}

export const test = base.extend<{
  authenticatedPage: Page;
  adminPage: Page;
}>({
  authenticatedPage: async ({ page, request }, use) => {
    const testEmail = "test-user@track-mymoney.com";
    await authenticateUser(page, request, testEmail);
    await use(page);
  },

  adminPage: async ({ page, request }, use) => {
    const adminEmail = "admin@track-mymoney.com";
    await authenticateUser(page, request, adminEmail);
    await use(page);
  },
});

export { expect };
