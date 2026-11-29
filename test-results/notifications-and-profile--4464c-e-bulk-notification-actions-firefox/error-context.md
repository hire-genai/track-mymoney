# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: notifications-and-profile.spec.ts >> Notifications >> should handle bulk notification actions
- Location: e2e\notifications-and-profile.spec.ts:29:3

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected value: 405
Received array: [200, 400, 404, 401]
```

# Test source

```ts
  1   | import { test, expect } from "@playwright/test";
  2   | 
  3   | test.describe("Notifications", () => {
  4   |   test("should fetch notifications", async ({ page }) => {
  5   |     const response = await page.request.get("/api/notifications");
  6   |     expect([200, 401]).toContain(response.status());
  7   | 
  8   |     if (response.status() === 200) {
  9   |       const data = await response.json();
  10  |       expect(Array.isArray(data) || typeof data === "object").toBe(true);
  11  |     }
  12  |   });
  13  | 
  14  |   test("should mark notification as read", async ({ page }) => {
  15  |     const response = await page.request.patch("/api/notifications/notif-123", {
  16  |       data: {
  17  |         read: true,
  18  |       },
  19  |     });
  20  | 
  21  |     expect([200, 400, 404, 401]).toContain(response.status());
  22  |   });
  23  | 
  24  |   test("should delete notification", async ({ page }) => {
  25  |     const response = await page.request.delete("/api/notifications/notif-123");
  26  |     expect([200, 404, 401]).toContain(response.status());
  27  |   });
  28  | 
  29  |   test("should handle bulk notification actions", async ({ page }) => {
  30  |     const response = await page.request.patch("/api/notifications", {
  31  |       data: {
  32  |         ids: ["notif-1", "notif-2", "notif-3"],
  33  |         action: "mark-as-read",
  34  |       },
  35  |     });
  36  | 
> 37  |     expect([200, 400, 404, 401]).toContain(response.status());
      |                                  ^ Error: expect(received).toContain(expected) // indexOf
  38  |   });
  39  | 
  40  |   test("should filter notifications by type", async ({ page }) => {
  41  |     const response = await page.request.get("/api/notifications?type=alert");
  42  |     expect([200, 401]).toContain(response.status());
  43  |   });
  44  | 
  45  |   test("should filter unread notifications", async ({ page }) => {
  46  |     const response = await page.request.get("/api/notifications?unread=true");
  47  |     expect([200, 401]).toContain(response.status());
  48  |   });
  49  | });
  50  | 
  51  | test.describe("Notification Types", () => {
  52  |   test("should handle budget alerts", async ({ page }) => {
  53  |     const response = await page.request.get("/api/notifications?type=budget");
  54  |     expect([200, 401]).toContain(response.status());
  55  |   });
  56  | 
  57  |   test("should handle goal notifications", async ({ page }) => {
  58  |     const response = await page.request.get("/api/notifications?type=goal");
  59  |     expect([200, 401]).toContain(response.status());
  60  |   });
  61  | 
  62  |   test("should handle system notifications", async ({ page }) => {
  63  |     const response = await page.request.get("/api/notifications?type=system");
  64  |     expect([200, 401]).toContain(response.status());
  65  |   });
  66  | 
  67  |   test("should handle billing notifications", async ({ page }) => {
  68  |     const response = await page.request.get("/api/notifications?type=billing");
  69  |     expect([200, 401]).toContain(response.status());
  70  |   });
  71  | 
  72  |   test("should handle sharing notifications", async ({ page }) => {
  73  |     const response = await page.request.get("/api/notifications?type=sharing");
  74  |     expect([200, 401]).toContain(response.status());
  75  |   });
  76  | });
  77  | 
  78  | test.describe("Profile Page", () => {
  79  |   test("should navigate to profile page", async ({ page }) => {
  80  |     await page.goto("/profile");
  81  |     const url = page.url();
  82  |     expect(url).toMatch(/profile|login/);
  83  |   });
  84  | 
  85  |   test("should display user profile information", async ({ page }) => {
  86  |     await page.goto("/profile");
  87  | 
  88  |     if (!page.url().includes("/login")) {
  89  |       // Check for profile elements
  90  |       const profileElements = await page.locator('[class*="profile"], [class*="user"]').count();
  91  |       expect(profileElements).toBeGreaterThanOrEqual(0);
  92  |     }
  93  |   });
  94  | 
  95  |   test("should allow editing profile", async ({ page }) => {
  96  |     await page.goto("/profile");
  97  | 
  98  |     if (!page.url().includes("/login")) {
  99  |       // Look for edit buttons
  100 |       const editButton = page.locator('button:has-text("Edit"), [aria-label*="edit"]');
  101 |       const editButtonCount = await editButton.count();
  102 |       expect(editButtonCount).toBeGreaterThanOrEqual(0);
  103 |     }
  104 |   });
  105 | 
  106 |   test("should display account settings", async ({ page }) => {
  107 |     await page.goto("/profile");
  108 | 
  109 |     if (!page.url().includes("/login")) {
  110 |       const pageContent = await page.content();
  111 |       const hasSettingsContent = /settings|preferences|account/i.test(pageContent);
  112 |       expect(typeof hasSettingsContent).toBe("boolean");
  113 |     }
  114 |   });
  115 | 
  116 |   test("should allow changing password", async ({ page }) => {
  117 |     await page.goto("/profile");
  118 | 
  119 |     if (!page.url().includes("/login")) {
  120 |       // Look for password change option
  121 |       const passwordElements = await page.locator('text=/password|change password/i').count();
  122 |       expect(passwordElements).toBeGreaterThanOrEqual(0);
  123 |     }
  124 |   });
  125 | 
  126 |   test("should display MFA settings", async ({ page }) => {
  127 |     await page.goto("/profile");
  128 | 
  129 |     if (!page.url().includes("/login")) {
  130 |       const pageContent = await page.content();
  131 |       const hasMFAContent = /mfa|two-factor|2fa|authenticator/i.test(pageContent);
  132 |       expect(typeof hasMFAContent).toBe("boolean");
  133 |     }
  134 |   });
  135 | 
  136 |   test("should allow managing connected accounts", async ({ page }) => {
  137 |     await page.goto("/profile");
```