/**
 * Invoice Parser Service — Multi-Provider AI
 * =========================================
 * Production-Level Module for AI Accountant — Kuwait (KD)
 * Parses arbitrary PDF invoices using the active local AI provider
 * (Ollama or LM Studio) and maps them to IFRS-compliant journal lines.
 *
 * Author: Haitham Soliman Abdou
 * IFRS Standards: IAS 1, IAS 37, IFRS 15
 * Currency: Kuwaiti Dinar (KWD) — 3 decimal places
 */

import { generateJson } from './geminiService';

// ─── Data Contracts ───────────────────────────────────────────────────────────

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
}

export interface ExtractedInvoice {
  /** Supplier / Vendor name */
  vendorName: string;
  /** Invoice reference number */
  invoiceNumber: string;
  /** Invoice issue date — ISO format YYYY-MM-DD */
  invoiceDate: string;
  /** Payment due date — ISO format YYYY-MM-DD */
  dueDate: string;
  /** Subtotal before tax */
  subtotal: number;
  /** VAT / Tax amount (if any) */
  taxAmount: number;
  /** Total payable amount */
  totalAmount: number;
  /** Currency code detected in PDF */
  detectedCurrency: string;
  /** FX rate to KWD (1.0 if already KWD) */
  fxRateToKWD: number;
  /** Line items extracted */
  lineItems: InvoiceLineItem[];
  /** Best-guess expense category */
  expenseCategory: string;
  /** Confidence score 0-100 */
  confidence: number;
  /** Any notes or caveats from AI */
  notes?: string;
}

export interface InvoiceJournalLine {
  journalNumber: number;
  journalName: string;
  lineNum: number;
  postingDate: string;
  accountType: number;
  accountNo: string;
  description: string;
  debitAmount: number | string;
  creditAmount: number | string;
  currencyCode: string;
  exchangeRate: number;
  offsetAccountType: number;
  offsetAccount: string;
  invoiceNo: string;
  documentNo: string;
  documentDate: string;
  dueDate: string;
  assetTransType: string;
  postingProfile: string;
  paymentMode: string;
  paymentReference: string;
  numberOfVoucher: number;
  activities: string;
  country: string;
  departments: string;
  projectId: string;
  propertyId: string;
}

// ─── Expense Category → GL Account Mapping (IFRS Chart of Accounts) ─────────

export const EXPENSE_ACCOUNT_MAP: Record<string, { account: string; label: string }> = {
  'rent':             { account: '60-001001', label: 'Rent Expense' },
  'utilities':        { account: '60-002001', label: 'Utilities Expense' },
  'maintenance':      { account: '60-003001', label: 'Maintenance Expense' },
  'office supplies':  { account: '60-004001', label: 'Office Supplies' },
  'medical':          { account: '60-005001', label: 'Medical Supplies' },
  'insurance':        { account: '60-006001', label: 'Insurance Expense' },
  'it services':      { account: '60-007001', label: 'IT Services' },
  'professional':     { account: '60-008001', label: 'Professional Fees' },
  'marketing':        { account: '60-009001', label: 'Marketing Expense' },
  'travel':           { account: '60-010001', label: 'Travel Expense' },
  'salaries':         { account: '60-011001', label: 'Salaries Expense' },
  'other':            { account: '60-099001', label: 'General Expense' },
};

const AP_CONTROL_ACCOUNT   = '20-000001'; // Accounts Payable Control (KWD)
const TAX_PAYABLE_ACCOUNT  = '21-000001'; // Input VAT / Tax Payable

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(isoDate: string): string {
  try {
    const d = new Date(isoDate);
    if (isNaN(d.getTime())) return isoDate;
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}-${mm}-${d.getUTCFullYear()}`;
  } catch {
    return isoDate;
  }
}

function roundKWD(amount: number): number {
  // Ensuring 3 decimal places precision for Kuwaiti Dinar
  return Number(Math.round(Number(amount + "e+3")) + "e-3");
}

function resolveExpenseAccount(category: string): string {
  if (!category) return EXPENSE_ACCOUNT_MAP['other'].account;
  const lower = category.toLowerCase().trim();
  
  // Direct match first
  if (EXPENSE_ACCOUNT_MAP[lower]) return EXPENSE_ACCOUNT_MAP[lower].account;
  
  // Fuzzy match
  for (const [key, val] of Object.entries(EXPENSE_ACCOUNT_MAP)) {
    if (lower.includes(key) || key.includes(lower)) return val.account;
  }
  
  return EXPENSE_ACCOUNT_MAP['other'].account;
}

// ─── AI Extraction Prompt ─────────────────────────────────────────────────────

function buildExtractionPrompt(text: string): string {
  return `You are a Senior Accountant AI specializing in IFRS invoice processing for Kuwait.
Analyze the following document text extracted from a PDF invoice or bill.

Return ONLY a single valid JSON object — no markdown, no explanation, no code fences.

JSON Schema:
{
  "vendorName": "full legal vendor/supplier name",
  "invoiceNumber": "invoice reference number",
  "invoiceDate": "YYYY-MM-DD",
  "dueDate": "YYYY-MM-DD (use invoiceDate + 30 days if not found)",
  "subtotal": number,
  "taxAmount": number (0 if no tax mentioned),
  "totalAmount": number,
  "detectedCurrency": "3-letter ISO code e.g. KWD, USD, SAR, EUR",
  "fxRateToKWD": number (1.0 if already KWD, else approximate conversion rate),
  "lineItems": [
    { "description": "string", "quantity": number, "unitPrice": number, "totalAmount": number }
  ],
  "expenseCategory": "one of: rent, utilities, maintenance, office supplies, medical, insurance, it services, professional, marketing, travel, salaries, other",
  "confidence": number between 0 and 100,
  "notes": "any ambiguities or assumptions made (optional)"
}

Rules:
- All monetary values must be positive numbers with up to 3 decimal places.
- If currency is NOT KWD, set fxRateToKWD to the approximate conversion rate to KWD.
- If a field is truly missing, use sensible defaults (0 for amounts, "UNKNOWN" for strings).
- Do NOT include any text outside the JSON object.
- Dates must be in YYYY-MM-DD format.

PDF Text (first 20000 chars):
${text.substring(0, 20000)}`;
}

// ─── Core AI Extraction ───────────────────────────────────────────────────────

export async function extractInvoiceData(pdfText: string): Promise<ExtractedInvoice> {
  const prompt = buildExtractionPrompt(pdfText);

  const raw = await generateJson<ExtractedInvoice>(prompt);

  const invoice: ExtractedInvoice = {
    vendorName:       String(raw.vendorName       || 'UNKNOWN VENDOR'),
    invoiceNumber:    String(raw.invoiceNumber    || `INV-${Date.now()}`),
    invoiceDate:      String(raw.invoiceDate      || new Date().toISOString().split('T')[0]),
    dueDate:          String(raw.dueDate          || new Date().toISOString().split('T')[0]),
    subtotal:         Math.abs(Number(raw.subtotal)    || 0),
    taxAmount:        Math.abs(Number(raw.taxAmount)   || 0),
    totalAmount:      Math.abs(Number(raw.totalAmount) || 0),
    detectedCurrency: String(raw.detectedCurrency || 'KWD'),
    fxRateToKWD:      Math.abs(Number(raw.fxRateToKWD) || 1),
    lineItems:        Array.isArray(raw.lineItems) ? raw.lineItems : [],
    expenseCategory:  String(raw.expenseCategory  || 'other'),
    confidence:       Number(raw.confidence)      || 50,
    notes:            raw.notes,
  };

  // Ensure totalAmount is consistent
  if (invoice.totalAmount === 0 && invoice.subtotal > 0) {
    invoice.totalAmount = roundKWD(invoice.subtotal + invoice.taxAmount);
  }

  return invoice;
}

// ─── Journal Entry Generator (IFRS Double-Entry) ─────────────────────────────
/**
 * Generates IFRS-compliant double-entry journal lines from an extracted invoice.
 *
 * Accounting Treatment (IAS 1 / IFRS 15):
 *   Dr.  Expense Account (expense category)       — net amount in KWD
 *   Dr.  Input VAT / Tax Payable                  — tax amount in KWD (if > 0)
 *   Cr.  Accounts Payable Control (20-000001)     — total amount in KWD
 *
 * @param invoice     Structured invoice data from AI extraction
 * @param journalBase Starting journal number (default 1)
 * @param fileIndex   Zero-based file index used for invoice numbering
 */
export function generateInvoiceJournalEntries(
  invoice: ExtractedInvoice,
  journalBase = 1,
  fileIndex   = 0,
): InvoiceJournalLine[] {
  const entries: InvoiceJournalLine[] = [];

  const postingDateISO = invoice.invoiceDate || new Date().toISOString().split('T')[0];
  const dueDateISO     = invoice.dueDate     || postingDateISO;
  const postingDateFmt = formatDate(postingDateISO);
  const dueDateFmt     = formatDate(dueDateISO);

  // Convert all amounts to KWD
  const fxRate          = invoice.fxRateToKWD || 1;
  const netAmountKWD    = roundKWD(invoice.subtotal    * fxRate);
  const taxAmountKWD    = roundKWD(invoice.taxAmount   * fxRate);
  const totalAmountKWD  = roundKWD(invoice.totalAmount * fxRate);

  const expenseAccount  = resolveExpenseAccount(invoice.expenseCategory);
  const vendorShort     = invoice.vendorName.split(' ').slice(0, 2).join('_').toUpperCase().substring(0, 8);
  const invoiceRef      = `${vendorShort}-${String(fileIndex + 1).padStart(3, '0')}`.substring(0, 20);

  const base = {
    journalNumber:    journalBase,
    journalName:      'APINV',
    postingDate:      postingDateFmt,
    documentDate:     postingDateFmt,
    dueDate:          dueDateFmt,
    currencyCode:     'KWD',
    exchangeRate:     100,
    invoiceNo:        invoiceRef,
    documentNo:       invoice.invoiceNumber.substring(0, 20),
    assetTransType:   '',
    postingProfile:   'Vend Post',
    paymentMode:      '',
    paymentReference: '',
    activities:       '',
    country:          '01',
    departments:      '',
    projectId:        '',
    propertyId:       '',
  };

  let lineNum = 1;

  // ── Dr. Expense Account ───────────────────────────────────────────────────────
  if (netAmountKWD > 0) {
    entries.push({
      ...base,
      lineNum,
      numberOfVoucher:    lineNum,
      accountType:        0,            // GL Account
      accountNo:          expenseAccount,
      description:        `${invoice.vendorName.substring(0, 25)} / ${invoice.expenseCategory.toUpperCase()} / ${invoice.invoiceNumber}`.substring(0, 60),
      debitAmount:        netAmountKWD,
      creditAmount:       '',
      offsetAccountType:  2,            // Vendor
      offsetAccount:      AP_CONTROL_ACCOUNT,
    });
    lineNum++;
  }

  // ── Dr. Input VAT (if applicable) ────────────────────────────────────────────
  if (taxAmountKWD > 0) {
    entries.push({
      ...base,
      lineNum,
      numberOfVoucher:    lineNum,
      accountType:        0,
      accountNo:          TAX_PAYABLE_ACCOUNT,
      description:        `Input VAT — ${invoice.invoiceNumber}`.substring(0, 60),
      debitAmount:        taxAmountKWD,
      creditAmount:       '',
      offsetAccountType:  2,
      offsetAccount:      AP_CONTROL_ACCOUNT,
    });
    lineNum++;
  }

  // ── Cr. Accounts Payable Control ─────────────────────────────────────────────
  entries.push({
    ...base,
    lineNum,
    numberOfVoucher:    lineNum,
    accountType:        2,              // Vendor
    accountNo:          AP_CONTROL_ACCOUNT,
    description:        `AP / ${invoice.vendorName.substring(0, 20)} / ${invoice.invoiceNumber}`.substring(0, 60),
    debitAmount:        '',
    creditAmount:       totalAmountKWD,
    offsetAccountType:  0,
    offsetAccount:      expenseAccount,
  });

  return entries;
}

// ─── Summary Helper ───────────────────────────────────────────────────────────

export interface InvoiceSummary {
  totalInvoices:  number;
  totalNetKWD:    number;
  totalTaxKWD:    number;
  totalGrossKWD:  number;
  byCategory:     Record<string, number>;
}

export function summariseInvoices(invoices: ExtractedInvoice[]): InvoiceSummary {
  const s: InvoiceSummary = {
    totalInvoices:  invoices.length,
    totalNetKWD:    0,
    totalTaxKWD:    0,
    totalGrossKWD:  0,
    byCategory:     {},
  };

  for (const inv of invoices) {
    const fx    = inv.fxRateToKWD || 1;
    const net   = roundKWD(inv.subtotal    * fx);
    const tax   = roundKWD(inv.taxAmount   * fx);
    const gross = roundKWD(inv.totalAmount * fx);

    s.totalNetKWD   += net;
    s.totalTaxKWD   += tax;
    s.totalGrossKWD += gross;

    const cat = inv.expenseCategory || 'other';
    s.byCategory[cat] = (s.byCategory[cat] || 0) + gross;
  }

  s.totalNetKWD   = roundKWD(s.totalNetKWD);
  s.totalTaxKWD   = roundKWD(s.totalTaxKWD);
  s.totalGrossKWD = roundKWD(s.totalGrossKWD);

  return s;
}
