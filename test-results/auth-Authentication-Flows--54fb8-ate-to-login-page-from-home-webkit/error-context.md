# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.spec.ts >> Authentication Flows >> should navigate to login page from home
- Location: e2e\auth.spec.ts:4:3

# Error details

```
Error: expect(page).toHaveURL(expected) failed

Expected: "http://localhost:3000/login"
Received: "http://localhost:3000/"
Timeout:  5000ms

Call log:
  - Expect "toHaveURL" with timeout 5000ms
    10 × locator resolved to <html lang="en" class="inter_fe8b9d92-module__LINzvG__variable">…</html>
       - unexpected value "http://localhost:3000/"

```

```yaml
- banner:
  - link "Track-MyMoney":
    - /url: /
    - img
    - text: Track
    - emphasis: "-MyMoney"
  - navigation:
    - link "Why now":
      - /url: "#control"
    - link "Dashboards":
      - /url: "#showcase"
    - link "How":
      - /url: "#how"
    - link "Features":
      - /url: "#latest"
    - link "Pricing":
      - /url: "#pricing"
  - link "Login":
    - /url: /login
- heading "Know exactly where your money goes." [level=1]
- paragraph: Life is fragile. The spreadsheet in your head isn't a plan. Drop a statement, snap a receipt, and turn months of noise into a clear, honest picture — for you, your partner, and the people you love.
- link "See plans — start free":
  - /url: "#pricing"
  - text: See plans — start free
  - img
- text: The truth about your money
- heading "For the price of one cup of coffee, take control of your money — and your life." [level=2]
- text: "01"
- heading "You can't improve what you can't see." [level=3]
- paragraph: Your bank hands you a wall of transactions. No totals, no categories, no trend. If you can't see where your money flows, you can't decide where it goes. Start seeing. Start deciding.
- text: "02"
- heading "The truth can be uncomfortable." [level=3]
- paragraph: Facing the number is the bravest thing you'll do this year. Not the biggest, not the hardest — the bravest. Once you look it in the eye, it stops controlling you.
- text: "03"
- heading "Set a goal. Watch it grow. Finish it." [level=3]
- paragraph: A real goal tracker that sits with you every month, nudging you quietly. You'll watch the bar climb and the finish line move closer — and you'll know exactly which habits got you there.
- paragraph: Banks won't tell you where your money goes — a financially literate customer is their least profitable one. Schools skip it too. Our entire life depends on this skill no one teaches us. It's time to teach yourself. We're here to help.
- text: — The reason we built Track-MyMoney
- link "Start free — see your first month in 60 seconds":
  - /url: "#pricing"
  - text: Start free — see your first month in 60 seconds
  - img
- text: For you, your partner, and the people you love. Cancel in one click.
- img
- text: Start today — free forever
- heading "Your future self will thank you for starting right now." [level=2]
- paragraph: Every month you wait is another month of blind spending. Take 60 seconds — see the real picture.
- link "Pick your plan — start free":
  - /url: "#pricing"
  - text: Pick your plan — start free
  - img
- img
- text: No credit card
- img
- text: Delete anytime
- img
- text: Setup in 60 seconds Why Track-MyMoney
- heading "Your bank shows transactions. We show you the whole story." [level=2]
- paragraph: Money slips through small purchases, forgotten subscriptions, and “just this once” dinners. You feel it — you can't name it. We turn a raw bank statement into a clear, categorized picture in under a minute so you stop guessing and start deciding.
- link "Start free — see your first month in 60 seconds":
  - /url: "#pricing"
  - text: Start free — see your first month in 60 seconds
  - img
- text: For you, your partner, and the people you love. Cancel in one click. What you'll see
- heading "Four tabs. One honest picture of your money." [level=2]
- paragraph: From today's spend to your six-month plan, from solo goals to a shared household view — every number comes from your own statements.
- text: Smart Budget Oct 2026 Save first. Cover essentials. Enjoy the rest. Every transaction lands in Income, Savings, Needs or Wants — with a live chip vs target. Income SGD 15,311 2 rows RECEIVED Savings 20% SGD 1,000 Target SGD 3,062 UNDER SGD 2,062 Needs 60% SGD 10,164 Target SGD 9,186 OVER SGD 978 Wants 20% SGD 4 Target SGD 3,062 UNDER SGD 3,058 Action Plan Nov 2026 → Apr 2027 Plan the next 6 months Slide Needs & Wants — Savings live-updates. Lock it to Monthly View. 6-month baseline · May → Oct 2026 Avg Income
- strong:
  - text: SGD 15,311
  - emphasis: /mo
- text: Avg Savings
- strong:
  - text: SGD 1,000
  - emphasis: /mo
- text: 7% rate · target 20% Avg Needs
- strong:
  - text: SGD 10,164
  - emphasis: /mo
- text: Avg Wants
- strong:
  - text: SGD 4
  - emphasis: /mo
- text: Groceries SGD 1,428
- strong: SGD 571
- text: Loan payments SGD 330
- strong: SGD 132
- text: Eating out SGD 1
- strong: SGD 0
- text: Goals Target Apr 2027 Your savings goals Each goal auto-tracks against your Savings bucket, nudges every month.
- img
- text: IN PROGRESS Spending-plan savings (1055/mo · 6 mo) SGD 0 of SGD 6,330 0% funded SGD 6,330 to go
- strong: FD
- text: Lock a lump sum
- strong: RD
- text: Auto-debit monthly
- strong: Auto-sweep
- text: Idle cash works Household You vs Sandeep · Oct 2026 Compare month-by-month without sharing transactions Only monthly bucket totals are shared — merchants and lines stay private on both sides. Income − same You
- strong: SGD 15,311
- text: Sandeep
- strong: SGD 15,311
- text: Savings Partner +SGD 1,000 You
- strong: SGD 0
- text: Sandeep
- strong: SGD 1,000
- text: Needs You +SGD 934 You
- strong: SGD 11,098
- text: Sandeep
- strong: SGD 10,164
- text: Wants You +SGD 67 You
- strong: SGD 71
- text: Sandeep
- strong: SGD 4
- text: Joint income
- strong: SGD 30,622
- text: Household savings rate
- strong: 3%
- text: Months available
- strong: "2"
- text: Asset Details Family Emergency Vault Take control of your life — a MUST-have step for every family. Assets, liabilities, documents, every access and emergency contact — organised so you and your partner can act in minutes when it matters most. Be prepared for any unforeseen circumstance.
- list:
  - listitem: Assets Life insurance, mutual funds, gold, bank accounts, property, money given — with current value
  - listitem: Liabilities Loans — home, car, personal, credit card — with outstanding balance
  - listitem: Documents Education, marriage, birth, passport — organised per family member
  - listitem: Access Will, POA, digital logins, 2FA, recovery codes
  - listitem: Contacts Spouse, lawyer, CA — in the order to call
  - listitem: Net Worth Live Assets − Liabilities snapshot at the top
- strong: Prepared for anything.
- text: Share with your partner on consent. Let Gemini pre-fill the vault from your documents. One tap away from everything — insurance to passports to loans.
- link "Start free — see your first month in 60 seconds":
  - /url: "#pricing"
  - text: Start free — see your first month in 60 seconds
  - img
- text: For you, your partner, and the people you love. Cancel in one click. How it works
- heading "From statement to clarity — in 60 seconds." [level=2]
- paragraph: No bank linking. No manual entry. Three steps, zero spreadsheets.
- link "First — grab your statement Download bank statement Step-by-step guides for HDFC, DBS, Chase, Barclays and more. We route you to your country automatically.":
  - /url: /banks
- text: 01 Upload
- heading "Drop your statement" [level=3]
- paragraph: PDF or CSV from 50+ banks. We parse it on your device — your data never leaves.
- list:
  - listitem:
    - img
    - text: Drag-and-drop PDF or CSV
  - listitem:
    - img
    - text: 50+ banks supported
  - listitem:
    - img
    - text: Duplicates auto-detected
- text: Upload statement
- img
- text: Drop PDF or CSV here or click to browse — HDFC, ICICI, Chase, DBS… 📄 HDFC_Oct_2026.pdf 218 KB · 47 transactions ✓ 02 AI categorize
- heading "Every transaction labelled, automatically" [level=3]
- paragraph: Our AI reads merchant names and tags each line into Needs, Wants, Savings. One-click fixes anything it missed.
- list:
  - listitem:
    - img
    - text: Groceries, rent, dining, EMI — all tagged
  - listitem:
    - img
    - text: Learns your overrides
  - listitem:
    - img
    - text: Works across currencies
- text: AI categorizing · 47 rows WHOLE FOODS Groceries & market -SGD 184 UBER TRIP Transport / fuel -SGD 31 NETFLIX Subscriptions & apps -SGD 15 PAYROLL Net monthly income +SGD 8,500 INDEX FUND Investments -SGD 1,000 03 Plan & act
- heading "See the plan, hit the goal" [level=3]
- paragraph: Compare months, split 20/60/20, and funnel surplus straight into savings goals you've set.
- list:
  - listitem:
    - img
    - text: Month-over-month trends
  - listitem:
    - img
    - text: Household / couples mode
  - listitem:
    - img
    - text: Goal progress + nudges
- text: Smart Budget · 20/60/20
- strong: Savings
- text: 20% SGD17k
- strong: Needs
- text: 60% SGD51k
- strong: Wants
- text: 20% SGD17k 🎯 Emergency fund SGD36,000 of SGD50,000
- strong: 72%
- link "Start free — see your first month in 60 seconds":
  - /url: "#pricing"
  - text: Start free — see your first month in 60 seconds
  - img
- text: For you, your partner, and the people you love. Cancel in one click. Born from your asks
- heading "You asked. We built." [level=2]
- paragraph: These are not “new app” features. Each one came from the overwhelming ask of real people — hundreds of survey responses from around the world kept repeating the same four pains. We listened, and we shipped.
- img
- text: SHIPPED
- heading "Upload Statement — or update manually" [level=3]
- paragraph: Drop a PDF/CSV and we extract every row with AI. Or add a cash purchase, forgotten expense, or out-of-band credit by hand in seconds. Your month stays honest either way.
- img
- text: SHIPPED
- heading "Action Plan — a 6-month plan, not a wish" [level=3]
- paragraph: Slide your Needs and Wants down, watch your Savings rate climb live, then lock it into real monthly targets. No spreadsheet, no yearly budget rituals.
- img
- text: SHIPPED
- heading "Goals that remind you every month" [level=3]
- paragraph: Create a goal — vacation, laptop, emergency fund — and a soft reminder appears in your Savings bucket every month until the deadline. You see it, you fund it.
- img
- text: SHIPPED
- heading "Invite your partner, decide together" [level=3]
- paragraph: Send an email invite, your partner joins with one click, and from then on both of you log in to the same household view — see each person's income, spending by bucket, and shared goal progress on one screen. No sharing passwords, no spreadsheets passed back and forth.
- img
- text: How Household works
- heading "One account, two people, zero drama." [level=3]
- paragraph: Most money fights start with “wait, who spent what?”. Household makes that question disappear — both partners log in to the same shared view, with each person's own bank data merged on one screen.
- text: "1"
- heading "Send a one-click invite" [level=4]
- paragraph: From the Household tab, type your partner's email. We email them a secure link that expires in 7 days. You never share your password.
- text: "2"
- heading "Partner joins with one click" [level=4]
- paragraph: They click the link, sign in (new account or existing), and the two accounts are linked as Person A and Person B. Each of you keeps your own login.
- text: "3"
- heading "Each uploads their own statements" [level=4]
- paragraph: Person A uploads their bank PDFs, Person B uploads theirs. Nothing is shared across accounts outside this app. Each person sees their own data plus the combined view.
- text: "4"
- heading "Plan together on the Household tab" [level=4]
- paragraph: Side-by-side monthly income, Needs vs Wants vs Savings per person, shared goals with partner split, and household-level insights. You both see the same truth — now you can decide what to do about it.
- img
- text: Revoke access anytime — their view empties instantly.
- img
- text: Each person's raw transactions stay private to them by default; the Household tab aggregates to totals.
- img
- text: Works on Pro Monthly and Pro Annual.
- link "Start free — see your first month in 60 seconds":
  - /url: "#pricing"
  - text: Start free — see your first month in 60 seconds
  - img
- text: For you, your partner, and the people you love. Cancel in one click. Pricing
- heading "Simple pricing. Life-changing value." [level=2]
- paragraph: Start free. Go Pro when you're ready to put this on autopilot.
- text: Free See how it works. No card needed. $ 0 /forever
- list:
  - listitem:
    - img
    - text: Bank statement upload (CSV / PDF)
  - listitem:
    - img
    - text: Smart Budget view
  - listitem:
    - img
    - text: AI-powered categorization
  - listitem:
    - img
    - text: Mobile + desktop access
  - listitem:
    - img
    - text: Two-factor authentication
  - listitem:
    - img
    - text: Delete your data anytime
  - listitem: — Asset Vault, Household, Receipts, Adviser (Pro)
- link "Start free →":
  - /url: /subscribe?plan=free
- text: MOST POPULAR Pro Monthly Enough for every bank you use. $ 5 /month
- list:
  - listitem:
    - img
    - text: Bank statements — PDF, CSV, Excel
  - listitem:
    - img
    - text: Receipts — snap a photo, we read it
  - listitem:
    - img
    - text: Action Plan — 6-month planning
  - listitem:
    - img
    - text: Unlimited Goals + monthly reminders
  - listitem:
    - img
    - text: Manual transactions
  - listitem:
    - img
    - text: "Household: invite your partner — each of you keeps your own login, sees a merged view, and chooses View / Edit access to the shared Asset Vault."
  - listitem:
    - img
    - text: Asset Vault — the file your family will thank you for
  - listitem:
    - img
    - text: Multi-currency + Hide amounts
  - listitem:
    - img
    - text: Two-factor authentication
  - listitem: — AI Adviser (Pro Annual only)
- button "Go Pro — $5 / month →"
- text: Less than a coffee a week. Cancel anytime. LAUNCH OFFER · FIRST 1,000 Pro Annual The full stack. Locked at launch price. $ 30 /year $60/year Save 50%
- list:
  - listitem:
    - img
    - text: Bank statements + Receipts
  - listitem:
    - img
    - text: AI Adviser — chat with your money
  - listitem:
    - img
    - text: Everything in Pro Monthly
  - listitem:
    - img
    - text: Asset Vault — for the people you love
  - listitem:
    - img
    - text: Household with partner access controls
  - listitem:
    - img
    - text: Priority support
  - listitem:
    - img
    - text: Grandfathered pricing — forever
  - listitem:
    - img
    - text: Early access to new features
- button "Grab launch price →"
- text: Limited to first 1,000 users. After that, standard annual pricing applies.
- paragraph: All plans include bank-grade encryption, zero ads, and no selling of your data — that's the whole point.
- contentinfo:
  - img
  - text: Track
  - emphasis: "-MyMoney"
  - paragraph: Budgeting built on your real bank statements. Honest numbers, every month.
  - heading "Product" [level=5]
  - link "Features":
    - /url: "#features"
  - link "Showcase":
    - /url: "#showcase"
  - link "How it works":
    - /url: "#how"
  - heading "Account" [level=5]
  - link "Sign in":
    - /url: /login
  - link "Create account":
    - /url: /login
  - link "Admin":
    - /url: /admin
  - heading "Learn" [level=5]
  - link "Why it matters":
    - /url: "#why"
  - link "Getting started":
    - /url: "#how"
  - link "Download bank statement":
    - /url: /banks
  - text: © 2026 Track-MyMoney · Built with care Your data stays yours
- link "Start free":
  - /url: /login
  - img
  - text: Start free
- alert
```

# Test source

```ts
  1   | import { test, expect } from "@playwright/test";
  2   | 
  3   | test.describe("Authentication Flows", () => {
  4   |   test("should navigate to login page from home", async ({ page }) => {
  5   |     await page.goto("/");
> 6   |     await expect(page).toHaveURL("/login");
      |                        ^ Error: expect(page).toHaveURL(expected) failed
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
  86  |     await page.click('button[type="submit"]');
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
```