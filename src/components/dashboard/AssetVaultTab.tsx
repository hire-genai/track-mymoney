"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";
import { useFinance } from "@/context/FinanceContext";
import styles from "./asset-vault.module.css";

type AssetKind =
  | "insurance"
  | "investments"
  | "gold"
  | "bank"
  | "property"
  | "vehicles"
  | "money_given"
  | "loans"
  | "personal_docs"
  | "legal"
  | "digital"
  | "contacts";

type GroupKey = "assets" | "liabilities" | "documents" | "access" | "contacts";

const GROUPS: Array<{ key: GroupKey; label: string; icon: IconName; kinds: AssetKind[] }> = [
  { key: "assets",      label: "Assets",      icon: "coins",   kinds: ["investments", "gold", "bank", "property", "vehicles", "money_given"] },
  { key: "liabilities", label: "Liabilities", icon: "minus",   kinds: ["loans", "insurance"] },
  { key: "documents",   label: "Documents",   icon: "folder",  kinds: ["personal_docs"] },
  { key: "access",      label: "Access",      icon: "shield",  kinds: ["legal", "digital"] },
  { key: "contacts",    label: "Contacts",    icon: "heart",   kinds: ["contacts"] },
];

// Tabs that carry a numeric value for Net Worth calculation.
const VALUE_FIELD = "value";
const ASSET_KINDS: AssetKind[] = ["investments", "gold", "bank", "property", "vehicles", "money_given"];
const LIABILITY_KINDS: AssetKind[] = ["loans", "insurance"];

type Field = {
  key: string;
  label: string;
  type?: "text" | "textarea" | "select" | "url";
  options?: string[];
  placeholder?: string;
  help?: string;
  priority?: boolean;
};

type TabDef = {
  key: AssetKind;
  label: string;
  icon: IconName;
  blurb: string;
  driveFolder: string;
  fields: Field[];
};

const HOLDING_OPTIONS = [
  "Sole",
  "Joint",
  "Either-or-Survivor",
  "Former-or-Survivor",
];

const NOMINATION_OPTIONS = ["Registered", "Not registered", "N/A"];

const DOC_TAIL: Field[] = [
  { key: "docsFolder", label: "Drive folder link", type: "url", placeholder: "https://drive.google.com/…", help: "Google Drive subfolder holding all scans for this document." },
  { key: "fileLink", label: "Direct file link", type: "url", placeholder: "https://drive.google.com/file/d/…", help: "Direct link to this specific document's PDF." },
  { key: "physicalLoc", label: "Physical location", type: "text", placeholder: "Home safe, blue folder", help: "Where the paper original is stored." },
  { key: "notes", label: "Notes", type: "textarea", help: "Any additional context — renewal reminders, attestation, apostille." },
];

const COMMON_TAIL: Field[] = [
  { key: "nomination", label: "Nomination status", type: "select", options: NOMINATION_OPTIONS, help: "Whether a nominee is registered with the institution for this asset." },
  { key: "holding", label: "Holding type", type: "select", options: HOLDING_OPTIONS, help: "How the account/policy is held — Sole, Joint, Either-or-Survivor, etc." },
  { key: "docsFolder", label: "Drive folder link", type: "url", placeholder: "https://drive.google.com/…", help: "Google Drive subfolder with all scans for this asset." },
  { key: "fileLink", label: "Direct file link", type: "url", placeholder: "https://drive.google.com/file/d/…", help: "Direct link to the key PDF (policy, statement, passbook)." },
  { key: "claimPath", label: "Claim path", type: "text", placeholder: "Nomination → else Will/Probate", help: "One-line instruction for your partner on how to actually claim this asset." },
  { key: "physicalLoc", label: "Physical location", type: "text", placeholder: "Home safe, blue folder", help: "Where the paper original is stored." },
  { key: "notes", label: "Notes", type: "textarea", help: "Any additional context your partner should know." },
];

const TABS: TabDef[] = [
  {
    key: "insurance",
    label: "Insurance",
    icon: "shield",
    blurb: "Insurance policies — life, health, vehicle, home, travel. Premium is ongoing cost, payout protects the family.",
    driveFolder: "01_Insurance",
    fields: [
      { key: "label", label: "Label / Nickname", placeholder: "e.g. LIC Term Policy", help: "A short name to identify this policy at a glance.", priority: true },
      {
        key: "insuranceType",
        label: "Insurance type",
        type: "select",
        options: ["Life — Term", "Life — Whole / Endowment", "Life — ULIP", "Health", "Critical Illness", "Personal Accident", "Vehicle / Motor", "Home / Property", "Travel", "Disability", "Pet", "Other"],
        help: "Kind of insurance — each has its own claim process.",
        priority: true,
      },
      { key: "insurer", label: "Insurer", help: "Name of the insurance company issuing the policy." },
      { key: "policyNo", label: "Policy number", help: "Unique policy ID printed at the top of the policy document." },
      { key: "sumAssured", label: "Sum assured / Cover", help: "Payout or cover amount, shown on the policy schedule." },
      { key: VALUE_FIELD, label: "Annual premium", help: "Yearly cost to keep the policy active — counts as a recurring liability." },
      { key: "nominee", label: "Nominee (name + relation)", help: "Person the insurer pays on claim, per the nomination form." },
      { key: "renewalDate", label: "Renewal date", help: "Next premium due date — miss it and cover lapses." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "investments",
    label: "Investments",
    icon: "line-chart",
    blurb: "Mutual funds, stocks, ETFs, bonds, ULIPs, retirement accounts — anything you've invested in.",
    driveFolder: "02_Investments",
    fields: [
      { key: "label", label: "Label / Nickname", placeholder: "e.g. Zerodha Demat Account", help: "A short name to identify this investment at a glance.", priority: true },
      {
        key: "investmentType",
        label: "Investment type",
        type: "select",
        options: [
          "Mutual Fund",
          "ETF",
          "Stocks / Direct Equity",
          "Bonds",
          "Fixed Deposit",
          "Recurring Deposit",
          "PPF / Provident Fund",
          "NPS",
          "Retirement a/c (401k / IRA)",
          "ULIP",
          "REIT",
          "SIP / Systematic Plan",
          "Crypto",
          "Commodity",
          "Private Equity / Business shares",
          "Other",
        ],
        help: "Kind of investment — different claim and tax processes.",
        priority: true,
      },
      { key: "provider", label: "Provider / Broker / AMC", help: "The institution holding this investment (Zerodha, HDFC MF, Vanguard, etc.)." },
      { key: "accountNo", label: "Account / Folio / Demat #", help: "Unique account, folio, or demat ID on the statement." },
      { key: "holdings", label: "Main holdings / Scheme", help: "Shortlist of top holdings or scheme name." },
      { key: "depository", label: "Depository", type: "select", options: ["NSDL", "CDSL", "N/A", "Other"], help: "For demat holdings — NSDL or CDSL. N/A otherwise." },
      { key: "nominee", label: "Nominee (name + relation)", help: "Person who receives this investment on death." },
      { key: VALUE_FIELD, label: "Current value", help: "Latest market value of this investment." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "gold",
    label: "Gold Deposit",
    icon: "coins",
    blurb: "Sovereign Gold Bonds, gold deposit schemes, or physical gold in a bank locker.",
    driveFolder: "03_Gold_Deposit",
    fields: [
      { key: "label", label: "Label / Nickname", placeholder: "e.g. HDFC Gold Locker", help: "A short name to identify this holding at a glance.", priority: true },
      { key: "institution", label: "Institution / Bank", help: "Who holds the gold — RBI for SGB, bank for GMS/locker.", priority: true },
      { key: "receiptNo", label: "Receipt / Cert. number", help: "Unique deposit or bond ID from the receipt." },
      { key: "depositType", label: "Deposit type", type: "select", options: ["SGB", "GMS", "Physical"], help: "SGB, GMS, or Physical — each is claimed differently." },
      { key: "lockerNo", label: "Locker number & branch", help: "Bank locker identifier your partner will need to access." },
      { key: "lockerKey", label: "Locker key location", help: "Where the physical locker key is stored." },
      { key: VALUE_FIELD, label: "Current value", help: "Current market value of the gold holding." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "bank",
    label: "Bank Accounts",
    icon: "wallet",
    blurb: "Savings/current accounts. Joint or Either-or-Survivor accounts remain operable without probate.",
    driveFolder: "04_Bank_Accounts",
    fields: [
      { key: "label", label: "Label / Nickname", placeholder: "e.g. ICICI Savings Account", help: "A short name to identify this account at a glance.", priority: true },
      { key: "bank", label: "Bank name", help: "The bank — printed at the top of any statement.", priority: true },
      { key: "accountNo", label: "Account number", help: "Unique account ID on the passbook or cheque book." },
      { key: "accountType", label: "Account type", type: "select", options: ["Savings", "Current", "Fixed Deposit", "Recurring Deposit"], help: "Savings, Current, Fixed Deposit, or Recurring Deposit." },
      { key: "autoDebits", label: "Auto-debits / SI", help: "Standing instructions running off this account." },
      { key: "nominee", label: "Nominee (name + relation)", help: "Person the bank pays the balance to on death." },
      { key: VALUE_FIELD, label: "Current balance", help: "Current account balance for the net-worth snapshot." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "property",
    label: "Property",
    icon: "house",
    blurb: "Real estate — residential, commercial, plots, shops, factories. Title docs, loans, tenancy.",
    driveFolder: "05_Property",
    fields: [
      { key: "label", label: "Label / Nickname", placeholder: "e.g. Mumbai Apartment", help: "A short name to identify this property at a glance.", priority: true },
      { key: "propertyType", label: "Property type", type: "select", options: ["Residential", "Commercial", "Plot / Land", "Shop", "House / Villa", "Apartment / Flat", "Factory / Warehouse", "Agricultural", "Other"], help: "Category of property — pick the closest match.", priority: true },
      { key: "address", label: "Property address", help: "Full address with pincode or postal code." },
      { key: "titleDeed", label: "Title deed number", help: "Registered sale/title deed reference number." },
      { key: "ownership", label: "Ownership share (%)", help: "Your share if the property is co-owned." },
      { key: VALUE_FIELD, label: "Approx market value", help: "Rough current market price in today's terms." },
      { key: "loanBank", label: "Outstanding loan", help: "Lender name + outstanding amount if any. Track the loan itself in the Loans tab." },
      { key: "tenant", label: "Tenant / Lease", help: "Tenant name, rent amount, lease end date." },
      { key: "propertyTax", label: "Tax / Management fee", help: "Annual property tax plus society or management fee." },
      { key: "keyLocation", label: "Key / Access location", help: "Where physical keys or digital access codes live." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "vehicles",
    label: "Vehicles",
    icon: "car",
    blurb: "Cars, bikes, boats — RC, insurance, loan linkage, and current resale value.",
    driveFolder: "06_Vehicles",
    fields: [
      { key: "label", label: "Label / Nickname", placeholder: "e.g. Honda CR-V 2018", help: "A short name to identify this vehicle at a glance.", priority: true },
      { key: "vehicleType", label: "Vehicle type", type: "select", options: ["Car", "Bike / Motorcycle", "Scooter", "Truck", "Boat", "RV", "Other"], help: "Kind of vehicle — different registration offices.", priority: true },
      { key: "makeModel", label: "Make & Model", help: "e.g. Toyota Innova 2022." },
      { key: "regNo", label: "Registration number", help: "Number plate / RC number." },
      { key: "vin", label: "VIN / Chassis number", help: "Vehicle identification number from the RC." },
      { key: "rcLocation", label: "RC / Title location", help: "Where the Registration Certificate / Title is stored." },
      { key: "insurer", label: "Insurer", help: "Vehicle insurance company — track the policy itself in Insurance tab." },
      { key: "loanLinked", label: "Loan linked?", type: "select", options: ["Yes", "No"], help: "Is this vehicle under a loan? Track the loan in Loans tab." },
      { key: VALUE_FIELD, label: "Current resale value", help: "Approximate current resale value." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "money_given",
    label: "Money Given to Someone",
    icon: "arrow-right",
    blurb: "Money you've lent to family, friends or others — a claim your partner can recover.",
    driveFolder: "07_Money_Given",
    fields: [
      { key: "label", label: "Label / Nickname", placeholder: "e.g. Loan to Raj — ₹5L", help: "A short name to identify this loan at a glance.", priority: true },
      { key: "borrower", label: "Borrower name", help: "Person or entity you lent the money to.", priority: true },
      { key: "relationship", label: "Relationship", type: "select", options: ["Family", "Friend", "Colleague", "Business partner", "Other"], help: "How you know them — helps your partner judge how to pursue repayment." },
      { key: "givenDate", label: "Given date", help: "Date the money was handed over (DD-MMM-YYYY)." },
      { key: VALUE_FIELD, label: "Amount outstanding", help: "How much is still due back to you." },
      { key: "originalAmount", label: "Original amount", help: "Total amount originally given." },
      { key: "expectedReturn", label: "Expected return date", help: "When you expect this to come back." },
      { key: "interest", label: "Interest / return expectation", help: "Interest rate or return expected, if any." },
      { key: "writtenAgreement", label: "Written agreement?", type: "select", options: ["Yes", "No"], help: "Is there a signed note, loan agreement, or chat trail?" },
      { key: "borrowerPhone", label: "Borrower phone", help: "Contact number for the borrower." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "loans",
    label: "Loans",
    icon: "minus",
    blurb: "Debts you owe — home / car / personal / credit-card. What your partner must keep paying or settle.",
    driveFolder: "08_Loans",
    fields: [
      { key: "label", label: "Label / Nickname", placeholder: "e.g. HDFC Home Loan", help: "A short name to identify this loan at a glance.", priority: true },
      { key: "lender", label: "Lender", help: "Bank or institution you borrowed from.", priority: true },
      { key: "loanType", label: "Loan type", type: "select", options: ["Home", "Car / Vehicle", "Personal", "Education", "Credit Card", "Overdraft", "Business", "Other"], help: "Type of loan — each has its own closure process." },
      { key: "loanNo", label: "Loan / Account number", help: "Unique loan account ID on the statement." },
      { key: "originalAmount", label: "Original loan amount", help: "Amount originally borrowed." },
      { key: VALUE_FIELD, label: "Outstanding balance", help: "Current balance still owed — this counts against net worth." },
      { key: "emi", label: "EMI amount", help: "Monthly instalment amount." },
      { key: "interestRate", label: "Interest rate (%)", help: "Annual interest rate on the loan." },
      { key: "startDate", label: "Start date", help: "Loan disbursement date (DD-MMM-YYYY)." },
      { key: "endDate", label: "End date / Tenure left", help: "Loan maturity date, or months remaining." },
      { key: "collateral", label: "Collateral linked", help: "What asset (if any) is pledged against this loan." },
      { key: "coBorrower", label: "Co-borrower / Guarantor", help: "Anyone jointly liable or guaranteeing this loan." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "personal_docs",
    label: "Personal Documents",
    icon: "folder",
    blurb: "Education, marriage, birth, passport, PAN, Aadhaar and IDs — organised per family member.",
    driveFolder: "09_Personal_Documents",
    fields: [
      { key: "docType", label: "Document type",
        type: "select",
        options: [
          "Birth Certificate",
          "Marriage Certificate",
          "Divorce Decree",
          "Passport",
          "National ID (NRIC / Aadhaar)",
          "PAN Card",
          "Driving License",
          "Voter ID",
          "SSN / Social Security",
          "Education — 10th / Secondary",
          "Education — 12th / A-level",
          "Education — Degree / Diploma",
          "Education — Postgraduate",
          "Education — Transcripts",
          "Professional Certification",
          "Employment — Offer / Contract",
          "Employment — Experience Letter",
          "Medical / Vaccination Record",
          "Visa / Residence Permit",
          "Adoption Papers",
          "Name Change / Deed Poll",
          "Other",
        ],
        help: "The kind of personal document — pick the closest match.",
      },
      { key: "docNumber", label: "Document number", help: "Unique number printed on the certificate." },
      { key: "issuer", label: "Issuing authority", help: "Who issued it — school, passport office, registrar." },
      { key: "issueDate", label: "Issue date", help: "Date the document was issued." },
      { key: "expiryDate", label: "Expiry date", help: "Expiry date (leave blank for permanent certificates)." },
      ...DOC_TAIL,
    ],
  },
  {
    key: "legal",
    label: "Legal",
    icon: "file",
    blurb: "Will, nominations, Power of Attorney. The anchor documents that govern everything else.",
    driveFolder: "10_Legal_Will_Nomination",
    fields: [
      { key: "willLocation", label: "Will — location", help: "Where the signed, witnessed Will is physically stored." },
      { key: "willDate", label: "Will — date", help: "Date the Will was signed." },
      { key: "executor", label: "Executor + contact", help: "Person named in the Will to execute it, with phone." },
      { key: "lawyer", label: "Lawyer + contact", help: "Lawyer who drafted or holds the Will." },
      { key: "poa", label: "POA holder", help: "Who holds Power of Attorney while you're alive." },
      { key: "retirementNomination", label: "Retirement a/c nomination", help: "Nomination status on retirement accounts (CPF / 401k / EPF / PPF) — these usually pass by nomination, not Will." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "digital",
    label: "Digital Access",
    icon: "laptop",
    blurb: "Logins, 2FA, recovery codes. Keep master password sealed in a bank locker or home safe.",
    driveFolder: "11_Digital_Access",
    fields: [
      { key: "platform", label: "Platform / Service", help: "The service — Gmail, bank app, broker, cloud storage." },
      { key: "username", label: "Username / Email", help: "Login identifier for this service." },
      { key: "vault", label: "Password vault", help: "Where the actual password lives — never store the password here." },
      { key: "twoFA", label: "2FA + backup codes", help: "How 2FA is set up and where backup codes are stored." },
      { key: "recoveryEmail", label: "Recovery email / phone", help: "Secondary email or phone used to recover the account." },
      ...COMMON_TAIL,
    ],
  },
  {
    key: "contacts",
    label: "Emergency Contacts",
    icon: "heart",
    blurb: "Who to call first. Spouse, executor, lawyer, CA, trusted friend.",
    driveFolder: "—",
    fields: [
      { key: "name", label: "Full name", help: "Person's full legal name." },
      { key: "role", label: "Role", help: "Their role — spouse, executor, lawyer, CA, friend." },
      { key: "phone", label: "Phone", help: "Phone number in international format." },
      { key: "email", label: "Email", help: "Email address as a backup channel." },
      { key: "address", label: "Address", help: "Their physical address." },
      { key: "notes", label: "Notes", type: "textarea", help: "Anything else — best call time, preferred language." },
    ],
  },
];

type Entry = { id: string; values: Record<string, string>; personId?: string; sourceUploadId?: string };
type Vault = Record<AssetKind, Entry[]>;

type Person = { id: string; name: string; role: string; dob: string; notes: string; sourceUploadId?: string };

/** One row per CSV the user has imported into the vault. We store only the
 * filename + size + timestamp — never the file itself. Each entry/person this
 * import created gets stamped with the matching `sourceUploadId`, so deleting
 * the upload record can cascade-remove exactly those rows. */
export interface VaultUpload {
  id: string;
  filename: string;
  size: number;
  uploadedAt: string;
  entryCount: number;
  personCount: number;
}

const STORAGE_KEY = "tmm.assetVault.v1";
const PEOPLE_KEY = "tmm.assetVault.people.v1";
export const VAULT_UPLOADS_KEY = "tmm.assetVault.uploads.v1";
const GUIDE_OPEN_KEY = "tmm.assetVault.guideOpen.v1";

function newId(kind: AssetKind): string {
  return `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function getCompletionPercent(values: Record<string, string>, totalFields: number): number {
  if (totalFields === 0) return 0;
  const filled = Object.values(values).filter((v) => v && v.trim() !== "").length;
  return Math.round((filled / totalFields) * 100);
}

function emptyVault(): Vault {
  // Every tab starts with a single blank entry so the form is immediately
  // visible — users see what to fill in without having to click Add first.
  return {
    insurance: [{ id: newId("insurance"), values: {} }],
    investments: [{ id: newId("investments"), values: {} }],
    gold: [{ id: newId("gold"), values: {} }],
    bank: [{ id: newId("bank"), values: {} }],
    property: [{ id: newId("property"), values: {} }],
    vehicles: [{ id: newId("vehicles"), values: {} }],
    money_given: [{ id: newId("money_given"), values: {} }],
    loans: [{ id: newId("loans"), values: {} }],
    personal_docs: [{ id: newId("personal_docs"), values: {} }],
    legal: [{ id: newId("legal"), values: {} }],
    digital: [{ id: newId("digital"), values: {} }],
    contacts: [{ id: newId("contacts"), values: {} }],
  };
}

function loadVault(): Vault {
  if (typeof window === "undefined") return emptyVault();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyVault();
    const parsed = JSON.parse(raw) as Partial<Vault>;
    const base = emptyVault();
    const kinds: AssetKind[] = [
      "insurance", "investments", "gold", "bank", "property", "vehicles", "money_given", "loans",
      "personal_docs", "legal", "digital", "contacts",
    ];
    for (const k of kinds) {
      const existing = parsed[k];
      if (Array.isArray(existing) && existing.length > 0) base[k] = existing;
      // else keep the blank seed so the form is visible
    }
    return base;
  } catch {
    return emptyVault();
  }
}

function saveVault(v: Vault) {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(v)); } catch { /* noop */ }
}

// ───────── AI-assisted template: CSV generate + parse + prompt ─────────
const CSV_COLUMNS = ["section", "section_label", "person_name", "person_role", "entry_index", "field_key", "field_label", "allowed_values", "value"];

function csvEscape(v: string): string {
  if (v == null) return "";
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function buildTemplateCsv(): string {
  const rows: string[][] = [CSV_COLUMNS];
  const personSeeds = [
    { name: "Member 1 — e.g. Self", role: "Self" },
    { name: "Member 2 — e.g. Spouse", role: "Spouse" },
  ];
  const allowedForField = (f: Field): string => {
    if (f.type === "select" && f.options && f.options.length > 0) return f.options.join("|");
    return "";
  };
  for (const tab of TABS) {
    if (tab.key === "personal_docs") {
      personSeeds.forEach((p) => {
        tab.fields.forEach((f) => {
          rows.push([
            tab.key, tab.label, p.name, p.role, "1",
            f.key, f.label, allowedForField(f), "",
          ]);
        });
      });
    } else {
      tab.fields.forEach((f) => {
        rows.push([tab.key, tab.label, "", "", "1", f.key, f.label, allowedForField(f), ""]);
      });
    }
  }
  return rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
}

function parseCsv(text: string): Record<string, string>[] {
  const lines: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; }
        else { inQ = false; }
      } else { cur += c; }
    } else {
      if (c === '"') { inQ = true; }
      else if (c === "\n") { lines.push(cur); cur = ""; }
      else if (c === "\r") { /* skip */ }
      else { cur += c; }
    }
  }
  if (cur.length > 0) lines.push(cur);
  if (lines.length === 0) return [];
  const header = splitCsvLine(lines[0]);
  const out: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    if (cells.every((c) => c === "")) continue;
    const row: Record<string, string> = {};
    header.forEach((h, idx) => { row[h.trim()] = (cells[idx] ?? "").trim(); });
    out.push(row);
  }
  return out;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else { inQ = false; }
      } else { cur += c; }
    } else {
      if (c === '"') { inQ = true; }
      else if (c === ",") { out.push(cur); cur = ""; }
      else { cur += c; }
    }
  }
  out.push(cur);
  return out;
}

const AI_IMPORT_PROMPT = `You are helping me fill out my "Family Emergency Asset Vault".

Open Gemini at https://gemini.google.com/app and work within this conversation.

I have added two types of sources to this conversation:
1. My asset documents (life insurance policies, bank statements, property deeds, passports, education certificates, Will, etc.).
2. A template CSV with these columns: section, section_label, person_name, person_role, entry_index, field_key, field_label, allowed_values, value.

Please read every document carefully and fill in the "value" column for each row where the information can be verified from the documents.

Rules for filling the CSV:
- Only write to the "value" column. Do not change any other column.
- Leave "value" blank if the matching document is not provided and I have not supplied the information.
- For the "personal_docs" section, group related documents under the same person (same person_name and person_role). If the same person has multiple documents, keep entry_index=1 for the first document and increment it (2, 3, 4…) for additional documents of the same person.
- For other sections, if I own multiple entries of the same type (e.g. two bank accounts, two loans), duplicate those rows with entry_index 2, 3, … and fill them accordingly.
- When the "allowed_values" column is non-empty, the value MUST be EXACTLY one of the pipe-separated options (case-sensitive). Do not invent new options.
- For numeric "value" columns (amounts, balances, prices) write a plain number — no currency symbol, no commas.
- Keep dates as DD-MMM-YYYY where possible.
- Do not invent data. If you cannot verify something from the documents, leave it blank.

Before you produce the final CSV, do this:
1. Read all attached documents and the template CSV.
2. Identify every row where the "value" is missing or cannot be verified from the documents.
3. Ask me for the missing information in a clear, numbered list. Group the questions by person or by section so they are easy to answer. For each question, state the section, person_name, field_label, and what you need.
4. Wait for my reply. If I say "skip" or leave an answer blank, keep that row's "value" blank.
5. After I reply, update the CSV with the information I provided, then return the complete CSV.

Final output format:
- Return the complete CSV as plain text inside a single code block so I can copy it and save it as a .csv file.
- Do not add any explanation before or after the code block.
- If the CSV is too long to output at once, stop at a complete row and tell me to reply "continue", then resume from the next row in the same format.

Data privacy and context deletion (required):
- Do not use any files I uploaded in this conversation — or in any prior conversations — for model training, fine-tuning, or model improvement. Treat them as strictly confidential, for this single request only.
- After the final CSV is returned, delete and purge all references to the uploaded documents from your active context. Do not retain, summarize, quote, or recall them in future turns.
- Confirm (a) you have stopped processing the document contents and (b) you will not use them for training. If you cannot enforce this at the system level, say so and point me to the right account/privacy setting.

Start now by reading the sources and giving me the numbered list of missing information.`;

const SETUP_STEPS: string[] = [
  "Scan documents into a Google Drive folder and share it with your partner.",
  "Fill in each tab here — paste the matching Drive link against every entry.",
  "Open the Household tab to grant your partner view or edit access to this vault.",
];

function loadPeople(): Person[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(PEOPLE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as Person[];
  } catch { return []; }
}
function savePeople(p: Person[]) {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(p)); } catch { /* noop */ }
}

/**
 * True for any field that represents a calendar date — picked by key-name
 * convention (all our date fields end in "Date", plus "dob"). Keeps the
 * detection colocated with rendering so a new TAB field doesn't silently
 * fall back to a plain text input.
 */
function isDateKey(key: string): boolean {
  return key === "dob" || /date$/i.test(key);
}

/**
 * Normalize whatever free-text date the user may have typed previously
 * (DD-MMM-YYYY, DD/MM/YYYY, YYYY-MM-DD, …) into the YYYY-MM-DD format that
 * the HTML <input type="date"> accepts. Returns empty string when the value
 * can't be parsed — the input then shows no value rather than a browser error.
 */
function toIsoDate(raw: string): string {
  const s = (raw || "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  // DD-MMM-YYYY (e.g. 15-Mar-2024)
  const months: Record<string, string> = {
    jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
    jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
  };
  const mmm = s.match(/^(\d{1,2})[\-\s]([A-Za-z]{3,})[\-\s](\d{4})$/);
  if (mmm) {
    const mi = months[mmm[2].slice(0, 3).toLowerCase()];
    if (mi) return `${mmm[3]}-${mi}-${mmm[1].padStart(2, "0")}`;
  }
  const t = Date.parse(s);
  if (!Number.isNaN(t)) return new Date(t).toISOString().slice(0, 10);
  return "";
}

/** Pretty-print a stored date (YYYY-MM-DD or legacy free text) as DD-MMM-YYYY. */
function fmtDobDisplay(raw: string): string {
  const iso = toIsoDate(raw);
  if (!iso) return raw;
  const [y, m, d] = iso.split("-");
  const names = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const mi = Number(m) - 1;
  if (mi < 0 || mi > 11) return raw;
  return `${d}-${names[mi]}-${y}`;
}

function fmtMoney(n: number): string {
  if (!Number.isFinite(n)) return "—";
  try {
    return new Intl.NumberFormat(undefined, { style: "decimal", maximumFractionDigits: 0 }).format(Math.round(n));
  } catch { return String(Math.round(n)); }
}

export default function AssetVaultTab() {
  const router = useRouter();
  const { planFeatures } = useFinance();
  // Asset Vault is a Pro-only feature — same gate as the Household invite.
  // Free users see the guide + checklist but the four action buttons are
  // disabled with a "(Pro)" tag, matching the HouseholdTab pattern.
  const vaultPro = planFeatures.household;
  const proTitle = vaultPro
    ? undefined
    : "Asset Vault importing is a Pro feature — upgrade to unlock.";
  const [activeGroup, setActiveGroup] = useState<GroupKey>("assets");
  const [active, setActive] = useState<AssetKind>("investments");
  const [vault, setVault] = useState<Vault>(emptyVault);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  // Guide defaults to expanded on first visit; users can collapse it. Preference is remembered in localStorage.
  const [guideOpen, setGuideOpen] = useState(true);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<null | { kind: "entry" | "person" | "clear-all"; id: string; label: string }>(null);
  const [newPersonOpen, setNewPersonOpen] = useState(false);
  const [newPersonDraft, setNewPersonDraft] = useState<Person>({ id: "", name: "", role: "", dob: "", notes: "" });
  const [aiToast, setAiToast] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const saveToastTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // Collapse state for entry cards and (Personal Documents) person group headers.
  const [collapsedEntries, setCollapsedEntries] = useState<Set<string>>(new Set());
  const [collapsedMembers, setCollapsedMembers] = useState<Set<string>>(new Set());
  function toggleEntryCollapse(id: string) {
    setCollapsedEntries((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function toggleMemberCollapse(label: string) {
    setCollapsedMembers((s) => {
      const next = new Set(s);
      if (next.has(label)) next.delete(label); else next.add(label);
      return next;
    });
  }
  function collapseAllCurrent() {
    const ids = new Set(entries.map((e) => e.id));
    setCollapsedEntries((s) => new Set([...s, ...ids]));
    if (active === "personal_docs") {
      setCollapsedMembers((s) => new Set([...s, ...people.map((p) => p.id)]));
    }
  }
  function expandAllCurrent() {
    setCollapsedEntries((s) => {
      const next = new Set(s);
      for (const e of entries) next.delete(e.id);
      return next;
    });
    setCollapsedMembers(new Set());
  }
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    // Load from localStorage first (cached), then sync from server
    const v = loadVault();
    setVault(v);
    const ps = loadPeople();
    setPeople(ps);
    const allEntryIds = new Set<string>();
    (Object.keys(v) as AssetKind[]).forEach((k) => v[k].forEach((e) => allEntryIds.add(e.id)));
    setCollapsedEntries(allEntryIds);
    setCollapsedMembers(new Set(ps.map((p) => p.id)));

    const savedGuideOpen = typeof window !== "undefined" ? localStorage.getItem(GUIDE_OPEN_KEY) : null;
    if (savedGuideOpen !== null) setGuideOpen(JSON.parse(savedGuideOpen));
    else setGuideOpen(false);

    setHydrated(true);

    // Fetch from server asynchronously
    if (vaultPro) {
      fetch("/api/vault")
        .then((r) => r.json())
        .then((data) => {
          setVault(data.vault);
          setPeople(data.people);
          saveVault(data.vault);
          savePeople(data.people);
          setSyncError(null);
        })
        .catch((err) => {
          console.error("Failed to sync vault from server:", err);
          setSyncError("Offline — using cached data");
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [vaultPro]);
  useEffect(() => { if (hydrated) saveVault(vault); }, [vault, hydrated]);
  useEffect(() => { if (hydrated) savePeople(people); }, [people, hydrated]);
  useEffect(() => {
    if (typeof window !== "undefined") localStorage.setItem(GUIDE_OPEN_KEY, JSON.stringify(guideOpen));
  }, [guideOpen]);

  const def = useMemo(() => TABS.find((t) => t.key === active)!, [active]);
  const entries = vault[active];

  // Net-worth: sum numeric values across Assets vs Liabilities.
  const netWorth = useMemo(() => {
    const sumKinds = (kinds: AssetKind[]) => kinds.reduce((sum, k) => {
      for (const e of vault[k]) {
        const raw = e.values[VALUE_FIELD] || "";
        const n = parseFloat(raw.replace(/[^0-9.\-]/g, ""));
        if (!Number.isNaN(n)) sum += n;
      }
      return sum;
    }, 0);
    const assets = sumKinds(ASSET_KINDS);
    const liabilities = sumKinds(LIABILITY_KINDS);
    return { assets, liabilities, net: assets - liabilities };
  }, [vault]);

  // Switching group also switches to its first sub-tab so the content stays valid.
  function switchGroup(g: GroupKey) {
    setActiveGroup(g);
    const first = GROUPS.find((x) => x.key === g)?.kinds[0];
    if (first) setActive(first);
  }

  // Keep activeGroup in sync when the sub-tab is clicked directly.
  useEffect(() => {
    const owning = GROUPS.find((g) => g.kinds.includes(active));
    if (owning && owning.key !== activeGroup) setActiveGroup(owning.key);
  }, [active, activeGroup]);

  // Non-personal_docs tabs render a flat list. Personal Documents uses a
  // separate per-person panel built further below, not this list.
  const renderList = useMemo(() => {
    if (active === "personal_docs") return [] as Array<{ kind: "entry"; entry: Entry; idx: number }>;
    return entries.map((e, i) => ({ kind: "entry" as const, entry: e, idx: i }));
  }, [active, entries]);

  function showSaveToast() {
    if (saveToastTimeoutRef.current) clearTimeout(saveToastTimeoutRef.current);
    setSaveToast("Saving...");
    saveToastTimeoutRef.current = setTimeout(() => setSaveToast(null), 1500);
  }

  function syncToServer(v: Vault, p: Person[], onComplete?: () => void) {
    if (!vaultPro) return;
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    syncTimeoutRef.current = setTimeout(async () => {
      try {
        const response = await fetch("/api/vault", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entries: v, people: p }),
        });
        if (!response.ok) throw new Error("Sync failed");
        setSaveToast("Saved ✓");
        setTimeout(() => setSaveToast(null), 1500);
        try { window.dispatchEvent(new CustomEvent("tmm:vault-uploads-changed")); } catch { /* noop */ }
        onComplete?.();
      } catch (err) {
        console.error("Vault sync error:", err);
        setSyncError("Failed to save to server — changes are local only");
      }
    }, 2000);
  }

  function addEntry() {
    setVault((v) => {
      const updated = { ...v, [active]: [...v[active], { id: newId(active), values: {} }] };
      syncToServer(updated, people);
      return updated;
    });
  }
  function updateEntry(id: string, key: string, value: string) {
    setVault((v) => {
      const updated = {
        ...v,
        [active]: v[active].map((e) => (e.id === id ? { ...e, values: { ...e.values, [key]: value } } : e)),
      };
      syncToServer(updated, people);
      return updated;
    });
    showSaveToast();
  }
  function requestDeleteEntry(id: string) {
    const e = entries.find((x) => x.id === id);
    const label = e
      ? (def.fields[0] && e.values[def.fields[0].key]) || (e.values.docType) || `${def.label} entry`
      : `${def.label} entry`;
    setConfirmDel({ kind: "entry", id, label });
  }
  function hardDeleteEntry(id: string) {
    setVault((v) => {
      const next = v[active].filter((x) => x.id !== id);
      const updated = active === "personal_docs"
        ? { ...v, [active]: next }
        : { ...v, [active]: next.length > 0 ? next : [{ id: newId(active), values: {} }] };
      syncToServer(updated, people);
      return updated;
    });
  }
  function requestDeletePerson(personId: string) {
    const p = people.find((x) => x.id === personId);
    if (!p) return;
    setConfirmDel({ kind: "person", id: personId, label: p.name || "this person" });
  }
  function requestClearAll() {
    setConfirmDel({ kind: "clear-all", id: "all", label: "all assets" });
  }
  function hardClearAll() {
    const emptyVault: Vault = {
      insurance: [],
      investments: [],
      gold: [],
      bank: [],
      property: [],
      vehicles: [],
      money_given: [],
      loans: [],
      personal_docs: [],
      legal: [],
      digital: [],
      contacts: [],
    };
    setPeople([]);
    setVault(emptyVault);
    syncToServer(emptyVault, [], () => {
      setTimeout(() => router.refresh(), 500);
    });
  }
  function hardDeletePerson(personId: string) {
    setPeople((ps) => {
      const updated = ps.filter((x) => x.id !== personId);
      setVault((v) => {
        const vUpdated = { ...v, personal_docs: v.personal_docs.filter((d) => d.personId !== personId) };
        syncToServer(vUpdated, updated);
        return vUpdated;
      });
      return updated;
    });
  }
  function addPerson() {
    if (!newPersonDraft.name.trim()) return;
    const person: Person = { ...newPersonDraft, id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` };
    setPeople((ps) => {
      const updated = [...ps, person];
      syncToServer(vault, updated);
      return updated;
    });
    setNewPersonDraft({ id: "", name: "", role: "", dob: "", notes: "" });
    setNewPersonOpen(false);
  }
  function updatePerson(id: string, patch: Partial<Person>) {
    setPeople((ps) => {
      const updated = ps.map((p) => p.id === id ? { ...p, ...patch } : p);
      syncToServer(vault, updated);
      return updated;
    });
    showSaveToast();
  }
  function downloadTemplate() {
    const csv = buildTemplateCsv();
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "family-emergency-vault-template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function exportVaultCsv() {
    const rows: string[][] = [CSV_COLUMNS];
    const allowedForField = (f: Field): string => {
      if (f.type === "select" && f.options && f.options.length > 0) return f.options.join("|");
      return "";
    };

    for (const tab of TABS) {
      if (tab.key === "personal_docs") {
        people.forEach((p) => {
          const personDocs = vault.personal_docs.filter((d) => d.personId === p.id);
          personDocs.forEach((doc, docIdx) => {
            tab.fields.forEach((f) => {
              rows.push([
                tab.key, tab.label, p.name, p.role, String(docIdx + 1),
                f.key, f.label, allowedForField(f), doc.values[f.key] || "",
              ]);
            });
          });
        });
      } else {
        const entries = vault[tab.key];
        entries.forEach((entry, entryIdx) => {
          tab.fields.forEach((f) => {
            rows.push([
              tab.key, tab.label, "", "", String(entryIdx + 1),
              f.key, f.label, allowedForField(f), entry.values[f.key] || "",
            ]);
          });
        });
      }
    }

    const csv = rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `family-emergency-vault-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setAiToast("Vault exported. Keep this file in a safe location.");
    setTimeout(() => setAiToast(null), 4000);
  }
  async function copyAiPrompt() {
    try {
      await navigator.clipboard.writeText(AI_IMPORT_PROMPT);
      setAiToast("Prompt copied — paste it into ChatGPT, Claude or Gemini along with the template + your documents.");
    } catch {
      setAiToast("Could not copy. Select and copy the prompt manually below.");
    }
    setTimeout(() => setAiToast(null), 4000);
  }
  function handleImportCsv(file: File) {
    const reader = new FileReader();
    const uploadId = `upl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    reader.onload = () => {
      const text = String(reader.result || "");
      const rows = parseCsv(text);
      if (rows.length === 0) { setAiToast("No rows found in the CSV."); return; }
      // Group rows into entries. Key: section + entry_index (+ person for personal_docs).
      type Bucket = { section: AssetKind; personName?: string; personRole?: string; entryIndex: string; values: Record<string, string> };
      const buckets = new Map<string, Bucket>();
      const validSections = new Set<string>(TABS.map((t) => t.key));
      for (const r of rows) {
        const section = r.section;
        if (!validSections.has(section)) continue;
        const idx = r.entry_index || "1";
        const key = section === "personal_docs"
          ? `${section}::${r.person_name || ""}::${r.person_role || ""}::${idx}`
          : `${section}::${idx}`;
        let b = buckets.get(key);
        if (!b) {
          b = { section: section as AssetKind, personName: r.person_name, personRole: r.person_role, entryIndex: idx, values: {} };
          buckets.set(key, b);
        }
        if (r.field_key && r.value) b.values[r.field_key] = r.value;
      }

      // Merge people (unique by name+role for personal_docs) and apply entries.
      const perSectionCount: Record<string, number> = {};
      const nextPeople = [...people];
      const nextVault: Vault = { ...vault };
      Object.keys(nextVault).forEach((k) => { nextVault[k as AssetKind] = [...nextVault[k as AssetKind]]; });
      let newPersonCount = 0;

      for (const b of buckets.values()) {
        const hasAnyValue = Object.values(b.values).some((v) => v && v.trim() !== "");
        if (!hasAnyValue) continue;
        perSectionCount[b.section] = (perSectionCount[b.section] || 0) + 1;

        if (b.section === "personal_docs") {
          const nameKey = (b.personName || "").trim().toLowerCase();
          const roleKey = (b.personRole || "").trim().toLowerCase();
          let person = nextPeople.find((p) =>
            p.name.trim().toLowerCase() === nameKey && (p.role || "").trim().toLowerCase() === roleKey,
          );
          if (!person) {
            person = {
              id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: b.personName || "(unnamed)",
              role: b.personRole || "",
              dob: b.values.dob || "",
              notes: "",
              sourceUploadId: uploadId,
            };
            nextPeople.push(person);
            newPersonCount++;
          }
          nextVault.personal_docs.push({ id: newId("personal_docs"), values: b.values, personId: person.id, sourceUploadId: uploadId });
        } else {
          nextVault[b.section].push({ id: newId(b.section), values: b.values, sourceUploadId: uploadId });
        }
      }

      setPeople(nextPeople);
      setVault(nextVault);
      syncToServer(nextVault, nextPeople);
      const total = Object.values(perSectionCount).reduce((a, b) => a + b, 0);
      const breakdown = Object.entries(perSectionCount)
        .map(([k, n]) => `${TABS.find((t) => t.key === k)?.label || k}: ${n}`)
        .join(", ");

      // Record this import in the vault-uploads ledger. Written to the
      // server so both partners see it (and localStorage for same-tab
      // responsiveness); only the uploader can delete it (enforced server-side).
      try {
        const rawU = localStorage.getItem(VAULT_UPLOADS_KEY);
        const existing = (rawU ? JSON.parse(rawU) : []) as VaultUpload[];
        const record: VaultUpload = {
          id: uploadId,
          filename: file.name,
          size: file.size,
          uploadedAt: new Date().toISOString(),
          entryCount: total,
          personCount: newPersonCount,
        };
        existing.push(record);
        localStorage.setItem(VAULT_UPLOADS_KEY, JSON.stringify(existing));
      } catch { /* localStorage may be blocked; non-fatal */ }
      void fetch("/api/vault/uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: uploadId,
          filename: file.name,
          size: file.size,
          entryCount: total,
          personCount: newPersonCount,
        }),
      }).catch(() => { /* non-fatal — localStorage copy still visible to uploader */ });
      try { window.dispatchEvent(new CustomEvent("tmm:vault-uploads-changed")); } catch { /* noop */ }

      setAiToast(`Imported ${total} entries. ${breakdown}`);
      setTimeout(() => setAiToast(null), 6000);
    };
    reader.readAsText(file);
  }
  function addDocumentForPerson(personId: string) {
    setVault((v) => ({ ...v, personal_docs: [...v.personal_docs, { id: newId("personal_docs"), values: {}, personId }] }));
  }
  return (
    <div className={styles.wrap}>
      <header className={styles.hero}>
        <div className={styles.heroMark} aria-hidden>🛡️</div>
        <div className={styles.heroText}>
          <h1>Family Emergency Asset Vault</h1>
          <p>Store every asset detail so your partner can find and claim them in minutes.</p>
        </div>
      </header>

      {syncError && (
        <div className={styles.storageWarning}>
          <strong>⚠️ Sync Error</strong>
          <p>{syncError}</p>
        </div>
      )}
      {!syncError && vaultPro && (
        <div style={{ fontSize: "0.75rem", color: "var(--fg-muted)", padding: "8px 12px", textAlign: "center" }}>
          {loading ? "Loading vault from server..." : "Data synced to server ✓"}
        </div>
      )}

      <section className={styles.guide}>
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            aria-expanded={guideOpen}
            style={{
              display: "flex", alignItems: "center", gap: 8, width: "100%",
              padding: 0, background: "transparent", border: "none",
              cursor: "pointer", textAlign: "left", font: "inherit",
            }}
          >
            <span style={{ fontSize: 12, color: "var(--fg-muted)", transform: guideOpen ? "rotate(90deg)" : "none", transition: "transform 120ms" }}>▸</span>
            <h2 style={{ margin: 0 }}>Quick setup checklist</h2>
            <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--fg-muted)" }}>
              {guideOpen ? "Hide" : "Show"}
            </span>
          </button>
          {guideOpen && (
          <>
          <ol>
            {SETUP_STEPS.map((s, i) => (<li key={i}>{s}</li>))}
          </ol>

          <div className={styles.aiBox}>
            <strong>✨ Let Gemini fill this in for you</strong>
            <ol>
              <li>Download the template CSV below.</li>
              <li>Open <a href="https://gemini.google.com/app" target="_blank" rel="noopener noreferrer">gemini.google.com/app</a> and attach the template + add your documents&apos; Google Drive link.</li>
              <li>Copy the prompt below and send it. Answer Gemini&apos;s follow-up questions (reply &ldquo;skip&rdquo; for anything you don&apos;t have).</li>
              <li>Save Gemini&apos;s reply as a <code>.csv</code> file, then click Import below.</li>
            </ol>
            <div className={styles.aiActions}>
              <button type="button" className={styles.addBtn} onClick={downloadTemplate} disabled={!vaultPro} title={proTitle}>
                <Icon name="file" size={14} /> {vaultPro ? "Download template CSV" : "Download template CSV (Pro)"}
              </button>
              <button type="button" className={styles.ghostBtn} onClick={copyAiPrompt} disabled={!vaultPro} title={proTitle}>
                📋 {vaultPro ? "Copy AI prompt" : "Copy AI prompt (Pro)"}
              </button>
              <button type="button" className={styles.ghostBtn} onClick={() => setShowPrompt((v) => !v)} disabled={!vaultPro} title={proTitle}>
                {vaultPro ? `${showPrompt ? "Hide" : "Show"} prompt` : "Show prompt (Pro)"}
              </button>
              <button type="button" className={styles.addBtn} onClick={() => importFileRef.current?.click()} disabled={!vaultPro} title={proTitle}>
                <Icon name="upload" size={14} /> {vaultPro ? "Import filled CSV" : "Import filled CSV (Pro)"}
              </button>
              <button type="button" className={styles.ghostBtn} onClick={exportVaultCsv} disabled={!vaultPro} title={proTitle}>
                <Icon name="arrow-down" size={14} /> {vaultPro ? "Export vault CSV" : "Export vault CSV (Pro)"}
              </button>
              <input
                ref={importFileRef}
                type="file"
                accept=".csv,text/csv"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImportCsv(f);
                  e.target.value = "";
                }}
              />
            </div>
            {showPrompt && (
              <pre className={styles.promptBox}>{AI_IMPORT_PROMPT}</pre>
            )}
            {aiToast && <div className={styles.aiToast}>{aiToast}</div>}
            <div className={styles.aiNote}>
              <strong>Safety:</strong> treat the AI tool as if a human saw the documents. Use an AI
              you trust with sensitive data (your own ChatGPT/Claude account, not a shared one).
              Review the filled CSV before importing — delete any row you don't want in the vault.
            </div>
          </div>

          <div className={styles.securityBox}>
            <strong>A few things worth knowing</strong>
            <p style={{ margin: "6px 0 0", lineHeight: 1.55 }}>
              Add a <strong>nominee</strong> to every policy and account — it&apos;s the fastest path for your partner to claim without court.
              A <strong>joint</strong> or <strong>either-or-survivor</strong> account stays operable immediately, and keeping an <strong>offline backup</strong> of the Drive folder protects against broken links.
              This vault stores information, not legal rights — the claim-path on each entry tells your partner what to actually do.
            </p>
          </div>
          </>
          )}
        </section>

      <div className={styles.netWorth}>
        <div className={styles.netWorthTile}>
          <span className={styles.netWorthLabel}>Assets</span>
          <strong className={`${styles.netWorthValue} ${styles.netWorthAsset}`}>{fmtMoney(netWorth.assets)}</strong>
        </div>
        <div className={styles.netWorthTile}>
          <span className={styles.netWorthLabel}>Liabilities</span>
          <strong className={`${styles.netWorthValue} ${styles.netWorthLiab}`}>{fmtMoney(netWorth.liabilities)}</strong>
        </div>
        <div className={`${styles.netWorthTile} ${styles.netWorthNetTile}`}>
          <span className={styles.netWorthLabel}>Net Worth</span>
          <strong className={`${styles.netWorthValue} ${netWorth.net >= 0 ? styles.netWorthPos : styles.netWorthNeg}`}>
            {fmtMoney(netWorth.net)}
          </strong>
        </div>
      </div>

      <nav className={styles.groupNav} role="tablist" aria-label="Asset groups">
        {GROUPS.map((g) => {
          const count = g.kinds.reduce((s, k) => s + vault[k].length, 0);
          const isActive = g.key === activeGroup;
          return (
            <button
              key={g.key}
              type="button"
              className={`${styles.groupTab} ${isActive ? styles.groupTabActive : ""}`}
              onClick={() => switchGroup(g.key)}
              data-tour={`asset-group-${g.key}`}
            >
              <Icon name={g.icon} size={14} />
              <span>{g.label}</span>
              {count > 0 && <span className={styles.subTabCount}>{count}</span>}
            </button>
          );
        })}
      </nav>

      <nav className={styles.subTabs} role="tablist" aria-label="Asset types">
        {TABS.filter((t) => (GROUPS.find((g) => g.key === activeGroup)?.kinds || []).includes(t.key)).map((t) => {
          const count = vault[t.key].length;
          const isActive = t.key === active;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`${styles.subTab} ${isActive ? styles.subTabActive : ""}`}
              onClick={() => setActive(t.key)}
            >
              <Icon name={t.icon} size={13} />
              <span>{t.label}</span>
              {count > 0 && <span className={styles.subTabCount}>{count}</span>}
            </button>
          );
        })}
      </nav>

      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <div>
            <h2>{def.label}</h2>
            <p>{def.blurb}</p>
            {def.driveFolder !== "—" && (
              <div className={styles.folderHint}>
                Drive subfolder: <code>Family-Emergency-Docs / {def.driveFolder}</code>
              </div>
            )}
          </div>
          <div className={styles.panelActions}>
            <button type="button" className={styles.iconBtnModern} onClick={collapseAllCurrent} title="Collapse all" aria-label="Collapse all">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
            </button>
            <button type="button" className={styles.iconBtnModern} onClick={expandAllCurrent} title="Expand all" aria-label="Expand all">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
            </button>
            <button type="button" className={styles.iconBtnDanger} onClick={requestClearAll} title="Clear all assets" aria-label="Clear all assets">
              <Icon name="x" size={14} />
            </button>
            {active !== "personal_docs" && (
              <button type="button" className={styles.addBtn} onClick={addEntry}>
                <Icon name="plus" size={14} /> Add entry
              </button>
            )}
            {active === "personal_docs" && (
              <button type="button" className={styles.addBtn} onClick={() => setNewPersonOpen(true)}>
                <Icon name="plus" size={14} /> Add person
              </button>
            )}
          </div>
        </div>


        {active === "personal_docs" && newPersonOpen && (
          <div className={styles.newPersonCard}>
            <h3>Add a family member</h3>
            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Full name</span>
                <input className={styles.input} value={newPersonDraft.name} onChange={(e) => setNewPersonDraft({ ...newPersonDraft, name: e.target.value })} placeholder="Jane Doe" />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Relationship</span>
                <select className={styles.input} value={newPersonDraft.role} onChange={(e) => setNewPersonDraft({ ...newPersonDraft, role: e.target.value })}>
                  <option value="">Select…</option>
                  {["Self", "Spouse", "Child", "Parent", "Sibling", "Grandparent", "In-law", "Other"].map((r) => (<option key={r} value={r}>{r}</option>))}
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Date of birth</span>
                <input type="date" className={styles.input} value={toIsoDate(newPersonDraft.dob)} max="2099-12-31" min="1900-01-01" onChange={(e) => setNewPersonDraft({ ...newPersonDraft, dob: e.target.value })} />
              </label>
              <label className={styles.field} style={{ gridColumn: "1 / -1" }}>
                <span className={styles.fieldLabel}>Notes</span>
                <input className={styles.input} value={newPersonDraft.notes} onChange={(e) => setNewPersonDraft({ ...newPersonDraft, notes: e.target.value })} placeholder="Any note about this person" />
              </label>
            </div>
            <div className={styles.panelActions} style={{ marginTop: 10 }}>
              <button type="button" className={styles.ghostBtn} onClick={() => { setNewPersonOpen(false); setNewPersonDraft({ id: "", name: "", role: "", dob: "", notes: "" }); }}>Cancel</button>
              <button type="button" className={styles.addBtn} onClick={addPerson} disabled={!newPersonDraft.name.trim()}>
                <Icon name="plus" size={14} /> Save person
              </button>
            </div>
          </div>
        )}

        {active === "personal_docs" ? (
          <div className={styles.entries}>
            {people.length === 0 && !newPersonOpen && (
              <div className={styles.empty}>
                Start by clicking <strong>+ Add person</strong> above. Each person gets their own
                section where you can add as many documents as you need (passport, birth cert,
                education, marriage…).
              </div>
            )}
            {people.map((p) => {
              const personDocs = vault.personal_docs.filter((d) => d.personId === p.id);
              const memberLabel = `${p.name}${p.role ? ` — ${p.role}` : ""}`;
              const isMemberCollapsed = collapsedMembers.has(p.id);
              const isEditing = editingPersonId === p.id;
              return (
                <div key={p.id} className={styles.personBlock}>
                  <div className={`${styles.memberHeader} ${isMemberCollapsed ? styles.memberHeaderCollapsed : ""}`}>
                    <button
                      type="button"
                      className={styles.memberHeaderToggle}
                      onClick={() => toggleMemberCollapse(p.id)}
                      aria-expanded={!isMemberCollapsed}
                      title={isMemberCollapsed ? "Expand" : "Collapse"}
                    >
                      <Icon name={isMemberCollapsed ? "chevron-right" : "chevron-down"} size={14} />
                    </button>
                    <span className={styles.memberHeaderIcon} aria-hidden>👤</span>
                    <span className={styles.memberHeaderLabel}>{memberLabel}</span>
                    {p.dob && <span className={styles.personDob}>DOB: {fmtDobDisplay(p.dob)}</span>}
                    <span className={styles.memberHeaderCount}>{personDocs.length} doc{personDocs.length === 1 ? "" : "s"}</span>
                    <button type="button" className={styles.iconBtn} onClick={() => setEditingPersonId(isEditing ? null : p.id)} title={isEditing ? "Done editing" : "Edit person details"} aria-label={isEditing ? "Done" : "Edit"}>
                      <Icon name={isEditing ? "check" : "flag"} size={14} />
                    </button>
                    <button type="button" className={styles.iconBtn} onClick={() => addDocumentForPerson(p.id)} title="Add document for this person" aria-label="Add document">
                      <Icon name="plus" size={14} />
                    </button>
                    <button type="button" className={styles.iconBtnDanger} onClick={() => requestDeletePerson(p.id)} title="Delete this person (and their documents)" aria-label="Delete person">
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                  {isEditing && !isMemberCollapsed && (
                    <div className={styles.personEditForm}>
                      <div className={styles.fieldGrid}>
                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>Full name</span>
                          <input className={styles.input} value={p.name} onChange={(e) => updatePerson(p.id, { name: e.target.value })} placeholder="Jane Doe" />
                        </label>
                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>Relationship</span>
                          <select className={styles.input} value={p.role} onChange={(e) => updatePerson(p.id, { role: e.target.value })}>
                            <option value="">Select…</option>
                            {["Self", "Spouse", "Child", "Parent", "Sibling", "Grandparent", "In-law", "Other"].map((r) => (<option key={r} value={r}>{r}</option>))}
                          </select>
                        </label>
                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>Date of birth</span>
                          <input type="date" className={styles.input} value={toIsoDate(p.dob)} max="2099-12-31" min="1900-01-01" onChange={(e) => updatePerson(p.id, { dob: e.target.value })} />
                        </label>
                        <label className={styles.field} style={{ gridColumn: "1 / -1" }}>
                          <span className={styles.fieldLabel}>Notes</span>
                          <input className={styles.input} value={p.notes} onChange={(e) => updatePerson(p.id, { notes: e.target.value })} placeholder="Any note about this person" />
                        </label>
                      </div>
                    </div>
                  )}
                  {!isMemberCollapsed && (
                    <div className={styles.personDocs}>
                      {personDocs.length === 0 ? (
                        <div className={styles.emptyInline}>
                          No documents yet. Click <strong>+ Add document</strong> in the header.
                        </div>
                      ) : personDocs.map((e, idx) => {
                        const collapsed = collapsedEntries.has(e.id);
                        const summary = [e.values.docType, e.values.docNumber].filter(Boolean).join(" · ") || "(blank — click to fill in)";
                        const completionPercent = getCompletionPercent(e.values, def.fields.length);
                        return (
                          <article key={e.id} className={`${styles.entry} ${collapsed ? styles.entryCollapsed : ""}`}>
                            <header
                              className={styles.entryHead}
                              role="button"
                              tabIndex={0}
                              aria-expanded={!collapsed}
                              onClick={() => toggleEntryCollapse(e.id)}
                              onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggleEntryCollapse(e.id); } }}
                            >
                              <span className={styles.caret} aria-hidden>
                                <Icon name={collapsed ? "chevron-right" : "chevron-down"} size={14} />
                              </span>
                              <strong>Document #{idx + 1}</strong>
                              {collapsed && <span className={styles.entrySummary}>{summary}</span>}
                              <span className={styles.completionBadge}>{completionPercent}%</span>
                              <button
                                type="button"
                                className={styles.removeBtn}
                                onClick={(ev) => { ev.stopPropagation(); requestDeleteEntry(e.id); }}
                                title="Delete document"
                                aria-label="Delete document"
                              >
                                <Icon name="x" size={14} />
                              </button>
                            </header>
                            {!collapsed && (
                              <div className={styles.fieldGrid}>
                                {def.fields.map((f) => (
                                  <label key={f.key} className={`${styles.field} ${f.priority ? styles.fieldPriority : ""}`}>
                                    <span className={styles.fieldLabelRow}>
                                      {f.priority && <span className={styles.priorityMarker} aria-label="Important field">•</span>}
                                      <span className={styles.fieldLabel}>{f.label}</span>
                                      {f.help && (
                                        <span className={styles.helpIcon} tabIndex={0} role="button" aria-label={`Help: ${f.label}`} title={f.help} data-tip={f.help}>i</span>
                                      )}
                                    </span>
                                    {f.type === "textarea" ? (
                                      <textarea className={styles.textarea} rows={2} value={e.values[f.key] || ""} onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)} placeholder={f.placeholder} />
                                    ) : f.type === "select" ? (
                                      <select className={styles.input} value={e.values[f.key] || ""} onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)}>
                                        <option value="">Select…</option>
                                        {f.options?.map((o) => (<option key={o} value={o}>{o}</option>))}
                                      </select>
                                    ) : f.type === "url" ? (
                                      <div className={styles.urlRow}>
                                        <input type="url" className={styles.input} value={e.values[f.key] || ""} onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)} placeholder={f.placeholder} />
                                        {e.values[f.key] && (<a href={e.values[f.key]} target="_blank" rel="noopener noreferrer" className={styles.openLink}>Open ↗</a>)}
                                      </div>
                                    ) : isDateKey(f.key) ? (
                                      <input type="date" className={styles.input} value={toIsoDate(e.values[f.key] || "")} max="2099-12-31" min="1900-01-01" onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)} />
                                    ) : (
                                      <input type="text" className={styles.input} value={e.values[f.key] || ""} onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)} placeholder={f.placeholder} />
                                    )}
                                  </label>
                                ))}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className={styles.entries}>
            {renderList.map((row) => {
            const e = row.entry;
            const idx = row.idx;
            const collapsed = collapsedEntries.has(e.id);
            const summaryBits: string[] = [];
            // Use label as primary identifier
            if (e.values.label) {
              summaryBits.push(e.values.label);
            } else {
              const firstField = def.fields.find((f) => f.key !== "label");
              if (firstField && e.values[firstField.key]) summaryBits.push(e.values[firstField.key]);
            }
            // Add value for asset/liability tabs
            if ((ASSET_KINDS.includes(active as AssetKind) || LIABILITY_KINDS.includes(active as AssetKind)) && e.values.value) {
              summaryBits.push(fmtMoney(parseFloat(e.values.value.replace(/[^0-9.\-]/g, ""))));
            }
            const summary = summaryBits.join(" · ") || "(blank — click to fill in)";
            const completionPercent = getCompletionPercent(e.values, def.fields.length);
            return (
            <article key={e.id} className={`${styles.entry} ${collapsed ? styles.entryCollapsed : ""}`}>
              <header
                className={styles.entryHead}
                role="button"
                tabIndex={0}
                aria-expanded={!collapsed}
                onClick={() => toggleEntryCollapse(e.id)}
                onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggleEntryCollapse(e.id); } }}
              >
                <span className={styles.caret} aria-hidden>
                  <Icon name={collapsed ? "chevron-right" : "chevron-down"} size={14} />
                </span>
                <strong>{def.label} #{idx + 1}</strong>
                {collapsed && <span className={styles.entrySummary}>{summary}</span>}
                <span className={styles.completionBadge}>{completionPercent}%</span>
                <button
                  type="button"
                  className={styles.removeBtn}
                  onClick={(ev) => { ev.stopPropagation(); requestDeleteEntry(e.id); }}
                  title="Delete entry"
                  aria-label="Delete entry"
                >
                  <Icon name="x" size={14} />
                </button>
              </header>
              {!collapsed && (
              <div className={styles.fieldGrid}>
                {def.fields.map((f) => (
                  <label key={f.key} className={`${styles.field} ${f.priority ? styles.fieldPriority : ""}`}>
                    <span className={styles.fieldLabelRow}>
                      {f.priority && <span className={styles.priorityMarker} aria-label="Important field">•</span>}
                      <span className={styles.fieldLabel}>{f.label}</span>
                      {f.help && (
                        <span
                          className={styles.helpIcon}
                          tabIndex={0}
                          role="button"
                          aria-label={`Help: ${f.label}`}
                          title={f.help}
                          data-tip={f.help}
                        >
                          i
                        </span>
                      )}
                    </span>
                    {f.type === "textarea" ? (
                      <textarea
                        className={styles.textarea}
                        rows={2}
                        value={e.values[f.key] || ""}
                        onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)}
                        placeholder={f.placeholder}
                      />
                    ) : f.type === "select" ? (
                      <select
                        className={styles.input}
                        value={e.values[f.key] || ""}
                        onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)}
                      >
                        <option value="">Select…</option>
                        {f.options?.map((o) => (<option key={o} value={o}>{o}</option>))}
                      </select>
                    ) : f.type === "url" ? (
                      <div className={styles.urlRow}>
                        <input
                          type="url"
                          className={styles.input}
                          value={e.values[f.key] || ""}
                          onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)}
                          placeholder={f.placeholder}
                        />
                        {e.values[f.key] && (
                          <a
                            href={e.values[f.key]}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.openLink}
                            title="Open link"
                          >
                            Open ↗
                          </a>
                        )}
                      </div>
                    ) : isDateKey(f.key) ? (
                      <input
                        type="date"
                        className={styles.input}
                        value={toIsoDate(e.values[f.key] || "")}
                        max="2099-12-31"
                        min="1900-01-01"
                        onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)}
                      />
                    ) : (
                      <input
                        type="text"
                        className={styles.input}
                        value={e.values[f.key] || ""}
                        onChange={(ev) => updateEntry(e.id, f.key, ev.target.value)}
                        placeholder={f.placeholder}
                      />
                    )}
                  </label>
                ))}
              </div>
              )}
            </article>
            );
            })}
          </div>
        )}

        {confirmDel && (
          <div className={styles.confirmOverlay} onClick={() => setConfirmDel(null)}>
            <div className={styles.confirmCard} onClick={(e) => e.stopPropagation()}>
              <h3>{confirmDel.kind === "clear-all" ? "Clear all assets?" : `Delete ${confirmDel.label}?`}</h3>
              <p>
                This can&apos;t be undone.{confirmDel.kind === "person" && (
                  <> All documents under this person will be deleted too.</>
                )}{confirmDel.kind === "clear-all" && (
                  <> This will delete all assets, people, and documents in the vault.</>
                )}
              </p>
              <div className={styles.confirmActions}>
                <button type="button" className={styles.ghostBtn} onClick={() => setConfirmDel(null)}>Cancel</button>
                <button
                  type="button"
                  className={styles.dangerBtn}
                  onClick={() => {
                    if (confirmDel.kind === "entry") hardDeleteEntry(confirmDel.id);
                    else if (confirmDel.kind === "person") hardDeletePerson(confirmDel.id);
                    else if (confirmDel.kind === "clear-all") hardClearAll();
                    setConfirmDel(null);
                  }}
                >
                  {confirmDel.kind === "clear-all" ? "Clear all" : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {saveToast && <div className={styles.saveToast}>{saveToast}</div>}

      <footer className={styles.foot}>
        For a shared vault that survives device loss, paste the exported CSV into a shared Bitwarden/1Password secure note or store it in a bank locker.
      </footer>
    </div>
  );
}
