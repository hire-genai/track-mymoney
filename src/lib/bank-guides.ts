/**
 * Static catalog of bank statement download guides, grouped by country.
 * Edit this file to add a bank or country — no DB, no CMS. The /banks route
 * renders whatever is here.
 */

export interface BankStep {
  title: string;
  body: string;
}

export interface BankGuide {
  id: string;        // kebab-case; used in URL and as React key
  name: string;      // display name
  format: "PDF" | "CSV" | "PDF or CSV";
  note?: string;     // optional one-liner (e.g. "PDF is password-protected by default")
  steps: BankStep[];
}

export interface CountrySection {
  code: string;      // ISO 3166-1 alpha-2
  label: string;     // display name
  flag: string;      // emoji
  banks: BankGuide[];
}

export const BANK_GUIDES: CountrySection[] = [
  {
    code: "IN",
    label: "India",
    flag: "🇮🇳",
    banks: [
      {
        id: "hdfc",
        name: "HDFC Bank",
        format: "PDF or CSV",
        note: "PDF statements are password-protected — password is your customer ID in CAPS + DDMM of your DOB.",
        steps: [
          { title: "Log in to NetBanking", body: "Go to netbanking.hdfcbank.com and sign in with your Customer ID + password." },
          { title: "Open Accounts → Statements", body: "From the top menu, pick Accounts, then Enquire → Account Statement." },
          { title: "Pick the account + period", body: "Select the account, choose a custom date range (one calendar month gives the cleanest result)." },
          { title: "Choose format: PDF", body: "Select PDF for the AI parser (CSV also works but PDF has merchant names)." },
          { title: "Download", body: "Click View → Download. Enter the PDF password when opening — or add it in Track-MyMoney's auto-forward settings." },
        ],
      },
      {
        id: "icici",
        name: "ICICI Bank",
        format: "PDF or CSV",
        steps: [
          { title: "Log in to iMobile or iNet", body: "Use iMobile Pay app or sign in at icicibank.com → Internet Banking." },
          { title: "My Accounts → Statements", body: "On the dashboard, tap your account and choose 'Statement'." },
          { title: "Pick date range", body: "Select the month you want. ICICI allows up to 12 months in one export." },
          { title: "Download as PDF", body: "Tap Download → PDF. Email delivery is also available if you prefer." },
        ],
      },
      {
        id: "sbi",
        name: "State Bank of India",
        format: "PDF or CSV",
        steps: [
          { title: "Log in to OnlineSBI", body: "Visit onlinesbi.sbi and sign in with your username + password." },
          { title: "Account Summary → Statement", body: "Click on the account number, then 'Transactions' or 'Account Statement'." },
          { title: "Set period + format", body: "Pick a date range. For best results pick last calendar month. Choose PDF." },
          { title: "Download", body: "Click 'Go' then the download icon. Save the PDF." },
        ],
      },
      {
        id: "axis",
        name: "Axis Bank",
        format: "PDF or CSV",
        steps: [
          { title: "Log in to Internet Banking", body: "Sign in at axisbank.com → Internet Banking Login." },
          { title: "Accounts → Statement", body: "Click 'Accounts', select your account, then 'Download Statement'." },
          { title: "Pick the month", body: "Choose a monthly or custom range. PDF or Excel both work." },
          { title: "Download", body: "Click Download. Axis PDFs are usually not password-protected." },
        ],
      },
    ],
  },
  {
    code: "SG",
    label: "Singapore",
    flag: "🇸🇬",
    banks: [
      {
        id: "dbs",
        name: "DBS / POSB",
        format: "PDF",
        note: "DBS eStatements are not password-protected.",
        steps: [
          { title: "Log in to digibank Online", body: "Go to dbs.com.sg and sign in with your digibank User ID and PIN." },
          { title: "My Accounts → eStatements", body: "From the top menu, choose 'My Accounts' then 'eStatement / eAdvice'." },
          { title: "Pick the month", body: "Select your account and the statement month. DBS keeps 7 years of history online." },
          { title: "Download PDF", body: "Click the month name — PDF opens in a new tab. Save with Ctrl+S / Cmd+S." },
        ],
      },
      {
        id: "ocbc",
        name: "OCBC",
        format: "PDF",
        steps: [
          { title: "Log in to OCBC Online Banking", body: "Sign in at ocbc.com with your access code and PIN." },
          { title: "Menu → eStatements", body: "From the hamburger menu, choose 'Customer Service' → 'eStatements / eAdvices'." },
          { title: "Choose statement month", body: "Select the account and month you need." },
          { title: "Download PDF", body: "Click the entry to open and save the PDF." },
        ],
      },
      {
        id: "uob",
        name: "UOB",
        format: "PDF",
        steps: [
          { title: "Log in to UOB Personal Internet Banking", body: "Sign in at uob.com.sg with your username and password." },
          { title: "My eStatement", body: "From the menu, click 'Customer Service' then 'eStatement Enquiry'." },
          { title: "Select account + month", body: "Pick the account and the statement period." },
          { title: "Download PDF", body: "Click the download link. Save locally." },
        ],
      },
    ],
  },
  {
    code: "US",
    label: "United States",
    flag: "🇺🇸",
    banks: [
      {
        id: "chase",
        name: "Chase",
        format: "PDF or CSV",
        steps: [
          { title: "Sign in to Chase Online", body: "Go to chase.com and sign in with your username + password." },
          { title: "Open the account", body: "Click the account tile on your dashboard." },
          { title: "Statements → Download", body: "Click 'Statements', then pick the statement month and choose 'Download as PDF'." },
          { title: "For CSV: use Activity → Download", body: "Alternatively, under 'Activity', pick a date range and click 'Download' to get CSV." },
        ],
      },
      {
        id: "bofa",
        name: "Bank of America",
        format: "PDF or CSV",
        steps: [
          { title: "Sign in at bankofamerica.com", body: "Log in with your Online ID and passcode." },
          { title: "Open account → Statements & Documents", body: "Click your account, then 'Statements & Documents' tab." },
          { title: "Pick the month", body: "Select the statement period. PDF opens in a new tab." },
          { title: "For CSV: Download Transactions", body: "From the account activity view, 'Download' → pick 'Comma Separated Values (CSV)' and the date range." },
        ],
      },
      {
        id: "wells-fargo",
        name: "Wells Fargo",
        format: "PDF or CSV",
        steps: [
          { title: "Sign in at wellsfargo.com", body: "Enter your username and password." },
          { title: "Statements & Documents", body: "From the account summary, click 'Statements & Documents'." },
          { title: "Pick statement month", body: "Select the month and format (PDF)." },
          { title: "For CSV: Download Account Activity", body: "From Account Activity, choose 'Download Account Activity' and select CSV." },
        ],
      },
    ],
  },
  {
    code: "GB",
    label: "United Kingdom",
    flag: "🇬🇧",
    banks: [
      {
        id: "barclays",
        name: "Barclays",
        format: "PDF or CSV",
        steps: [
          { title: "Log in to Online Banking", body: "Sign in at barclays.co.uk with your membership number." },
          { title: "Your statements", body: "From the account, click 'Statements' in the side menu." },
          { title: "Pick month + PDF", body: "Choose the month and click 'Download PDF'." },
          { title: "For CSV", body: "Use 'Download transactions' → CSV, pick a date range." },
        ],
      },
      {
        id: "hsbc",
        name: "HSBC UK",
        format: "PDF",
        steps: [
          { title: "Log in to HSBC Online Banking", body: "Sign in at hsbc.co.uk." },
          { title: "Statements", body: "Select your account, then 'Statements'." },
          { title: "Download month", body: "Pick the month. Click Download to save the PDF." },
        ],
      },
      {
        id: "lloyds",
        name: "Lloyds Bank",
        format: "PDF or CSV",
        steps: [
          { title: "Log in to Internet Banking", body: "Sign in at lloydsbank.com." },
          { title: "Statements", body: "On your account page, click 'View statements'." },
          { title: "Pick + download", body: "Select the statement month and format (PDF or CSV)." },
        ],
      },
    ],
  },
  {
    code: "AU",
    label: "Australia",
    flag: "🇦🇺",
    banks: [
      {
        id: "commbank",
        name: "CommBank (CBA)",
        format: "PDF or CSV",
        steps: [
          { title: "Log in to NetBank", body: "Sign in at commbank.com.au with your Client Number and password." },
          { title: "Settings → Statements", body: "From the menu, go to 'Settings & Services' → 'Statements'." },
          { title: "Pick account + month", body: "Choose your account and the statement period." },
          { title: "Download PDF", body: "Click the entry to download." },
        ],
      },
      {
        id: "anz",
        name: "ANZ",
        format: "PDF or CSV",
        steps: [
          { title: "Log in to ANZ Internet Banking", body: "Sign in at anz.com.au." },
          { title: "Open the account", body: "Click your account." },
          { title: "Download statement", body: "Click 'Download statement' → pick month and format." },
        ],
      },
    ],
  },
];

export function countrySection(code: string | null | undefined): CountrySection | null {
  if (!code) return null;
  return BANK_GUIDES.find((c) => c.code === code.toUpperCase()) ?? null;
}

export function bankGuide(countryCode: string, bankId: string): BankGuide | null {
  const country = countrySection(countryCode);
  if (!country) return null;
  return country.banks.find((b) => b.id === bankId) ?? null;
}
