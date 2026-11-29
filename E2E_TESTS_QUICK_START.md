# E2E Tests Quick Start Guide

## Setup

```bash
# Install Playwright (already done)
npm install @playwright/test

# Install Playwright browsers
npx playwright install
```

## Running Tests

### All Tests
```bash
npx playwright test
```

### Specific Test File
```bash
npx playwright test e2e/auth.spec.ts
```

### Specific Test
```bash
npx playwright test e2e/auth.spec.ts -g "should navigate to login"
```

### With UI Mode (Interactive)
```bash
npx playwright test --ui
```

### Headed Mode (See Browser)
```bash
npx playwright test --headed
```

### Specific Browser
```bash
npx playwright test --project=chromium
```

### Debug Mode
```bash
npx playwright test --debug
```

## Viewing Results

### HTML Report
```bash
npx playwright show-report
```

## Test Files

| File | Tests | Focus Area |
|------|-------|-----------|
| auth.spec.ts | 17 | Login, OTP, MFA |
| api.spec.ts | 39 | REST API endpoints |
| dashboard.spec.ts | 33 | Dashboard UI |
| household.spec.ts | 26 | Household sharing |
| spending-plans.spec.ts | 19 | Budget planning |
| billing.spec.ts | 29 | Subscriptions |
| admin.spec.ts | 25 | Admin features |
| assets-and-vault.spec.ts | 28 | Assets management |
| notifications-and-profile.spec.ts | 38 | User profile |
| imports-and-adviser.spec.ts | 37 | File import, AI |

## Total: 291 Tests

## Browser Coverage
- Chromium (Desktop)
- Firefox (Desktop)
- WebKit (Desktop)
- Mobile Chrome
- Mobile Safari

## Reports Generated
- HTML report: `playwright-report/index.html`
- Screenshots on failure: `test-results/*/`
- Videos on failure: `test-results/*/`
