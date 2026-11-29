import { test as base, expect } from "@playwright/test";
import type { Page, APIRequestContext } from "@playwright/test";

// Wait for server to be ready
async function waitForServer(baseURL: string, maxRetries: number = 10): Promise<void> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await fetch(`${baseURL}/api/auth/me`, {
        method: "GET",
      });
      if (response.ok || response.status === 401) {
        return; // Server is ready
      }
    } catch (e) {
      // Server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

async function authenticateUser(
  page: Page,
  context: APIRequestContext,
  email: string,
  retries: number = 3,
): Promise<void> {
  const baseURL = "http://localhost:3000";

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      // Step 1: Send OTP with timeout
      let otpRes;
      try {
        otpRes = await Promise.race([
          context.post(`${baseURL}/api/auth/send-otp`, {
            data: { email },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("OTP timeout")), 15000),
          ),
        ]);
      } catch (e) {
        if (attempt < retries - 1) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
        console.warn(`Failed to send OTP after ${retries} attempts`);
        return;
      }

      if (!otpRes.ok) {
        console.warn(`OTP send failed: ${otpRes.status()}`);
        if (attempt < retries - 1) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
        return;
      }

      const otpData = (await otpRes.json().catch(() => ({ devCode: undefined }))) as {
        devCode?: string;
      };
      const code = otpData.devCode || "TESTCODE1234567890";

      // Step 2: Verify OTP (and create/login user)
      let verifyRes;
      try {
        verifyRes = await Promise.race([
          context.post(`${baseURL}/api/auth/verify-otp`, {
            data: {
              email,
              code,
              name: email.split("@")[0],
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Verify timeout")), 15000),
          ),
        ]);
      } catch (e) {
        console.warn(`OTP verification timeout: ${e}`);
        if (attempt < retries - 1) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
        return;
      }

      if (!verifyRes.ok) {
        console.warn(`OTP verification failed: ${verifyRes.status()}`);
        if (attempt < retries - 1) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
        return;
      }

      // Extract cookies from the response and set them in the page
      const setCookieHeaders = verifyRes.headers()["set-cookie"];
      if (setCookieHeaders) {
        const cookies = setCookieHeaders.split(",").map((cookie) => {
          const [nameValue] = cookie.split(";");
          const [name, value] = nameValue.split("=");
          return {
            name: name.trim(),
            value: value.trim(),
            url: baseURL,
          };
        });
        await page.context().addCookies(cookies);
      }

      return; // Success
    } catch (error) {
      if (attempt === retries - 1) {
        console.warn(`Authentication failed for ${email} after ${retries} attempts:`, error);
      }
    }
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
