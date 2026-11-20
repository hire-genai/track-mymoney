import type { Metadata } from "next";
import BanksClient from "./BanksClient";
import { BANK_GUIDES } from "@/lib/bank-guides";

export const metadata: Metadata = {
  title: "How to download your bank statement · Track-MyMoney",
  description: "Step-by-step guides for downloading a PDF or CSV statement from banks in India, Singapore, the United States, the UK, and Australia.",
};

export default function BanksPage() {
  return <BanksClient countries={BANK_GUIDES} />;
}
