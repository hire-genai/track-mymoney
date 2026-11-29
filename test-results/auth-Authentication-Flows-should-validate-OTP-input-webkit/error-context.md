# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.spec.ts >> Authentication Flows >> should validate OTP input
- Location: e2e\auth.spec.ts:80:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for locator('button[type="submit"]')
    - locator resolved to <button disabled type="submit" class="login-module__WEZH7G__primary">Continue</button>
  - attempting click action
    2 × waiting for element to be visible, enabled and stable
      - element is not enabled
    - retrying click action
    - waiting 20ms
    2 × waiting for element to be visible, enabled and stable
      - element is not enabled
    - retrying click action
      - waiting 100ms
    46 × waiting for element to be visible, enabled and stable
       - element is not enabled
     - retrying click action
       - waiting 500ms
    - waiting for element to be visible, enabled and stable

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e3]:
    - generic [ref=e4]:
      - generic [ref=e5]:
        - link "Go to home" [ref=e6]:
          - /url: /
          - generic [ref=e10]:
            - text: Track
            - emphasis [ref=e11]: "-MyMoney"
        - generic [ref=e12]: Thanks for choosing us.
      - heading "Build the money habit that changes everything." [level=2] [ref=e13]
      - generic [ref=e14]:
        - generic [ref=e15]:
          - generic [ref=e16]: 💡
          - generic [ref=e17]:
            - strong [ref=e18]: Awareness beats willpower.
            - paragraph [ref=e19]: You can't manage what you can't see — we show every dollar, rupee, or euro clearly.
        - generic [ref=e20]:
          - generic [ref=e21]: 🌱
          - generic [ref=e22]:
            - strong [ref=e23]: Pay yourself first, always.
            - paragraph [ref=e24]: Set aside for future-you before anything else — small, automatic, compounding.
        - generic [ref=e25]:
          - generic [ref=e26]: 🧭
          - generic [ref=e27]:
            - strong [ref=e28]: A budget is a plan for freedom.
            - paragraph [ref=e29]: Needs, wants, savings — the 60/20/20 split keeps your money honest.
        - generic [ref=e30]:
          - generic [ref=e31]: 🛡️
          - generic [ref=e32]:
            - strong [ref=e33]: Insure the life you've built.
            - paragraph [ref=e34]: Emergency fund, term cover, health — the three walls that stop one bad month from undoing a decade.
    - generic [ref=e35]:
      - generic [ref=e36]:
        - heading "Login to your account" [level=1] [ref=e37]
        - paragraph [ref=e38]: Enter your email and we'll send a 10-character verification code — no password required.
      - generic [ref=e39]:
        - generic [ref=e40]: Email address
        - textbox "you@example.com" [active] [ref=e41]: test@example.com
        - button "Continue" [disabled] [ref=e42]
      - paragraph [ref=e43]: Secured by one-time verification code
    - generic [ref=e46]: Track-MyMoney · Your data stays yours.
  - button "Open Next.js Dev Tools" [ref=e52] [cursor=pointer]
  - alert [ref=e56]
```

# Test source

```ts
  1   | import { test, expect } from "@playwright/test";
  2   | 
  3   | test.describe("Authentication Flows", () => {
  4   |   test("should navigate to login page from home", async ({ page }) => {
  5   |     await page.goto("/");
  6   |     await expect(page).toHaveURL("/login");
  7   |   });
  8   | 
  9   |   test("should display login form", async ({ page }) => {
  10  |     await page.goto("/login");
  11  | 
  12  |     // Check for email input
  13  |     await expect(page.locator('input[type="email"]')).toBeVisible();
  14  | 
  15  |     // Check for submit button
  16  |     const submitButton = page.locator('button[type="submit"]');
  17  |     await expect(submitButton).toBeVisible();
  18  |   });
  19  | 
  20  |   test("should validate email format", async ({ page }) => {
  21  |     await page.goto("/login");
  22  | 
  23  |     const emailInput = page.locator('input[type="email"]');
  24  |     await emailInput.fill("invalid-email");
  25  |     await page.click('button[type="submit"]');
  26  | 
  27  |     // Should show validation error or stay on login page
  28  |     await expect(page).toHaveURL("/login");
  29  |   });
  30  | 
  31  |   test("should handle valid email submission", async ({ page }) => {
  32  |     await page.goto("/login");
  33  | 
  34  |     const emailInput = page.locator('input[type="email"]');
  35  |     await emailInput.fill("test@example.com");
  36  | 
  37  |     const submitButton = page.locator('button[type="submit"]');
  38  |     await submitButton.click();
  39  | 
  40  |     // Should navigate or show OTP screen
  41  |     // Wait for either OTP input or error message
  42  |     const otpInput = page.locator('input[placeholder*="OTP"], input[placeholder*="otp"]');
  43  |     const errorMessage = page.locator('text=/error|invalid/i');
  44  | 
  45  |     await Promise.race([
  46  |       otpInput.waitFor({ timeout: 5000 }),
  47  |       errorMessage.waitFor({ timeout: 5000 }),
  48  |     ]).catch(() => {
  49  |       // Either OTP or error should appear
  50  |     });
  51  |   });
  52  | 
  53  |   test("should send OTP to email", async ({ page }) => {
  54  |     await page.goto("/login");
  55  | 
  56  |     const emailInput = page.locator('input[type="email"]');
  57  |     const testEmail = "test-otp@track-mymoney.com";
  58  |     await emailInput.fill(testEmail);
  59  | 
  60  |     const submitButton = page.locator('button[type="submit"]');
  61  |     await submitButton.click();
  62  | 
  63  |     // Wait for OTP input field
  64  |     const otpInput = page.locator('input[placeholder*="OTP"], input[placeholder*="otp"]');
  65  |     await otpInput.waitFor({ timeout: 5000 }).catch(() => {
  66  |       // OTP field might not appear if email is invalid
  67  |     });
  68  |   });
  69  | 
  70  |   test("should handle logout", async ({ page }) => {
  71  |     // This test assumes there's a way to authenticate first
  72  |     // In practice, you'd use a test fixture or API to create a session
  73  |     await page.goto("/api/auth/logout", { waitUntil: "networkidle" });
  74  | 
  75  |     // Should clear session and redirect to login
  76  |     await page.goto("/dashboard", { waitUntil: "networkidle" });
  77  |     await expect(page).toHaveURL("/login");
  78  |   });
  79  | 
  80  |   test("should validate OTP input", async ({ page }) => {
  81  |     await page.goto("/login");
  82  | 
  83  |     const emailInput = page.locator('input[type="email"]');
  84  |     await emailInput.fill("test@example.com");
  85  | 
> 86  |     await page.click('button[type="submit"]');
      |                ^ Error: page.click: Test timeout of 30000ms exceeded.
  87  | 
  88  |     // Check if OTP input appears
  89  |     const otpInput = page.locator('input[placeholder*="OTP"], input[placeholder*="otp"]');
  90  |     await otpInput.waitFor({ timeout: 5000 }).catch(() => {});
  91  | 
  92  |     if (await otpInput.isVisible().catch(() => false)) {
  93  |       // Try submitting empty OTP
  94  |       const submitButton = page.locator('button[type="submit"]');
  95  |       await submitButton.click();
  96  | 
  97  |       // Should show validation error
  98  |       await expect(page).toHaveURL("/login");
  99  |     }
  100 |   });
  101 | 
  102 |   test("should check auth status endpoint", async ({ page }) => {
  103 |     const response = await page.goto("/api/auth/me", { waitUntil: "networkidle" });
  104 |     expect(response?.status()).toBeGreaterThanOrEqual(200);
  105 |   });
  106 | 
  107 |   test("should handle invalid OTP", async ({ page }) => {
  108 |     await page.goto("/login");
  109 | 
  110 |     const emailInput = page.locator('input[type="email"]');
  111 |     await emailInput.fill("test@example.com");
  112 | 
  113 |     await page.click('button[type="submit"]');
  114 | 
  115 |     // Fill OTP with invalid code
  116 |     const otpInput = page.locator('input[placeholder*="OTP"], input[placeholder*="otp"]');
  117 |     await otpInput.waitFor({ timeout: 5000 }).catch(() => {});
  118 | 
  119 |     if (await otpInput.isVisible().catch(() => false)) {
  120 |       await otpInput.fill("INVALID123");
  121 |       await page.click('button[type="submit"]');
  122 | 
  123 |       // Should show error or stay on login
  124 |       await expect(page).toHaveURL("/login");
  125 |     }
  126 |   });
  127 | });
  128 | 
  129 | test.describe("MFA Setup", () => {
  130 |   test("should navigate to MFA page", async ({ page }) => {
  131 |     // This would require being authenticated first
  132 |     await page.goto("/mfa").catch(() => {});
  133 | 
  134 |     // Should redirect to login if not authenticated
  135 |     const url = page.url();
  136 |     expect(url).toMatch(/login|mfa/);
  137 |   });
  138 | 
  139 |   test("should check MFA status endpoint", async ({ page }) => {
  140 |     const response = await page.goto("/api/mfa/status", { waitUntil: "networkidle" });
  141 |     expect(response?.status()).toBeGreaterThanOrEqual(200);
  142 |   });
  143 | 
  144 |   test("should handle MFA setup request", async ({ page }) => {
  145 |     const response = await page.request.post("/api/mfa/setup", {
  146 |       data: {},
  147 |     });
  148 | 
  149 |     // Should handle the request (might return 401 if not authenticated)
  150 |     expect([200, 401, 400]).toContain(response.status());
  151 |   });
  152 | 
  153 |   test("should handle MFA verify request", async ({ page }) => {
  154 |     const response = await page.request.post("/api/mfa/verify", {
  155 |       data: { code: "123456" },
  156 |     });
  157 | 
  158 |     // Should handle the request
  159 |     expect([200, 401, 400]).toContain(response.status());
  160 |   });
  161 | 
  162 |   test("should handle MFA disable request", async ({ page }) => {
  163 |     const response = await page.request.post("/api/mfa/disable", {
  164 |       data: {},
  165 |     });
  166 | 
  167 |     // Should handle the request
  168 |     expect([200, 401, 400]).toContain(response.status());
  169 |   });
  170 | });
  171 | 
  172 | test.describe("Authentication Edge Cases", () => {
  173 |   test("should handle empty email", async ({ page }) => {
  174 |     await page.goto("/login");
  175 | 
  176 |     const submitButton = page.locator('button[type="submit"]');
  177 |     await submitButton.click();
  178 | 
  179 |     // Should show validation error or not submit
  180 |     await expect(page).toHaveURL("/login");
  181 |   });
  182 | 
  183 |   test("should handle special characters in email", async ({ page }) => {
  184 |     await page.goto("/login");
  185 | 
  186 |     const emailInput = page.locator('input[type="email"]');
```