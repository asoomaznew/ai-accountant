import React, { useState, useCallback, useRef, useMemo } from 'react';
import * as pdfjs from 'pdfjs-dist';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import {
  extractInvoiceData,
  generateInvoiceJournalEntries,
  summariseInvoices,
  EXPENSE_ACCOUNT_MAP,
  type ExtractedInvoice,
  type InvoiceJournalLine,
  type InvoiceSummary,
} from '../services/invoiceParserService';
import { SpinnerIcon, ProcessIcon, DownloadIcon, XIcon, CheckCircleIcon, XCircleIcon, ClockIcon } from './icons';

pdfjs.GlobalWorkerOptions.workerSrc = `https://esm.sh/pdfjs-dist@4.5.136/build/pdf.worker.mjs`;

// ─── Types ────────────────────────────────────────────────────────────────────
type FileStatus = 'pending' | 'processing' | 'done' | 'error';

interface FileResult {
  file: File;
  status: FileStatus;
  invoice?: ExtractedInvoice;
  entries?: InvoiceJournalLine[];
  error?: string;
}

// ─── Sub-components ───────────────────────────────────────────────────────────
const StatusBadge: React.FC<{ status: FileStatus }> = ({ status }) => {
  const map = {
    done:       <span className="flex items-center gap-1 text-green-400 text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-green-400/30 bg-green-400/10"><CheckCircleIcon className="w-3 h-3" /> Done</span>,
    error:      <span className="flex items-center gap-1 text-red-400 text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-red-400/30 bg-red-400/10"><XCircleIcon className="w-3 h-3" /> Error</span>,
    processing: <span className="flex items-center gap-1 text-sky-400 text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-sky-400/30 bg-sky-400/10"><SpinnerIcon className="w-3 h-3 animate-spin" /> Processing</span>,
    pending:    <span className="flex items-center gap-1 text-slate-500 text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-slate-700 bg-slate-800"><ClockIcon className="w-3 h-3" /> Pending</span>,
  };
  return map[status];
};

const ConfidenceBadge: React.FC<{ score: number }> = ({ score }) => {
  const color = score >= 80 ? 'text-green-400' : score >= 50 ? 'text-yellow-400' : 'text-red-400';
  return <span className={`text-xs font-semibold ${color}`}>{score}% confidence</span>;
};

const InvoiceCard: React.FC<{ result: FileResult }> = ({ result }) => {
  const { invoice } = result;
  if (!invoice) return null;
  const amountKWD = (invoice.totalAmount * (invoice.fxRateToKWD || 1)).toFixed(3);
  const catInfo = EXPENSE_ACCOUNT_MAP[invoice.expenseCategory] || EXPENSE_ACCOUNT_MAP['other'];

  return (
    <div className="bg-dark-300/60 border border-dark-300 rounded-lg p-4 space-y-2 animate-fade-in">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-slate-200 text-sm truncate">{result.file.name}</p>
        <div className="flex items-center gap-2 flex-shrink-0">
          <ConfidenceBadge score={invoice.confidence} />
          <StatusBadge status={result.status} />
        </div>
      </div>
      {result.status === 'error' && (
        <p className="text-red-400 text-xs">{result.error}</p>
      )}
      {result.status === 'done' && invoice && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs mt-2">
          <div><span className="text-slate-500">Vendor:</span> <span className="text-slate-200">{invoice.vendorName}</span></div>
          <div><span className="text-slate-500">Invoice #:</span> <span className="text-slate-200">{invoice.invoiceNumber}</span></div>
          <div><span className="text-slate-500">Date:</span> <span className="text-slate-200">{invoice.invoiceDate}</span></div>
          <div><span className="text-slate-500">Due:</span> <span className="text-slate-200">{invoice.dueDate}</span></div>
          <div><span className="text-slate-500">Currency:</span> <span className="text-slate-200">{invoice.detectedCurrency} → KWD ({invoice.fxRateToKWD}x)</span></div>
          <div><span className="text-slate-500">Total KWD:</span> <span className="text-emerald-400 font-bold">{amountKWD} KD</span></div>
          <div><span className="text-slate-500">Category:</span> <span className="text-sky-400">{invoice.expenseCategory}</span></div>
          <div><span className="text-slate-500">GL Account:</span> <span className="text-purple-400">{catInfo.account}</span></div>
          {invoice.taxAmount > 0 && (
            <div><span className="text-slate-500">VAT:</span> <span className="text-yellow-400">{(invoice.taxAmount * invoice.fxRateToKWD).toFixed(3)} KD</span></div>
          )}
          {invoice.notes && (
            <div className="col-span-2"><span className="text-slate-500">Notes:</span> <span className="text-slate-400 italic">{invoice.notes}</span></div>
          )}
        </div>
      )}
    </div>
  );
};

const SummaryPanel: React.FC<{ summary: InvoiceSummary }> = ({ summary }) => (
  <div className="bg-gradient-to-br from-sky-900/30 to-indigo-900/30 border border-sky-700/40 rounded-lg p-4 space-y-3">
    <h3 className="text-sm font-bold text-sky-300 uppercase tracking-wider">Batch Summary (KWD)</h3>
    <div className="grid grid-cols-3 gap-3 text-center">
      <div className="bg-dark-300/50 rounded p-2">
        <p className="text-xs text-slate-500">Net Amount</p>
        <p className="text-lg font-bold text-slate-200">{summary.totalNetKWD.toFixed(3)}</p>
      </div>
      <div className="bg-dark-300/50 rounded p-2">
        <p className="text-xs text-slate-500">VAT</p>
        <p className="text-lg font-bold text-yellow-400">{summary.totalTaxKWD.toFixed(3)}</p>
      </div>
      <div className="bg-dark-300/50 rounded p-2">
        <p className="text-xs text-slate-500">Total Gross</p>
        <p className="text-lg font-bold text-emerald-400">{summary.totalGrossKWD.toFixed(3)}</p>
      </div>
    </div>
    {Object.keys(summary.byCategory).length > 0 && (
      <div className="space-y-1">
        <p className="text-xs text-slate-500 font-semibold">By Category:</p>
        {Object.entries(summary.byCategory).map(([cat, amt]) => (
          <div key={cat} className="flex justify-between text-xs">
            <span className="text-slate-400 capitalize">{cat}</span>
            <span className="text-slate-200 font-mono">{(amt as number).toFixed(3)} KD</span>
          </div>
        ))}
      </div>
    )}
  </div>
);

// ─── Journal Lines Table ──────────────────────────────────────────────────────
const JournalLinesPreview: React.FC<{ entries: InvoiceJournalLine[] }> = ({ entries }) => {
  if (entries.length === 0) return null;
  return (
    <div className="overflow-x-auto rounded-lg border border-dark-300 max-h-64">
      <table className="min-w-full text-xs">
        <thead className="bg-dark-300 sticky top-0">
          <tr>
            {['#', 'Journal', 'Account', 'Description', 'Dr. KWD', 'Cr. KWD'].map(h => (
              <th key={h} className="px-2 py-1.5 text-left text-slate-400 font-semibold whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={i} className={`border-t border-dark-300/50 ${i % 2 === 0 ? 'bg-dark-300/20' : ''}`}>
              <td className="px-2 py-1 text-slate-500">{e.lineNum}</td>
              <td className="px-2 py-1 text-purple-400 font-mono">{e.journalName}</td>
              <td className="px-2 py-1 text-sky-400 font-mono">{e.accountNo}</td>
              <td className="px-2 py-1 text-slate-300 max-w-[200px] truncate">{e.description}</td>
              <td className="px-2 py-1 text-emerald-400 font-mono text-right">{e.debitAmount !== '' ? Number(e.debitAmount).toFixed(3) : ''}</td>
              <td className="px-2 py-1 text-red-400 font-mono text-right">{e.creditAmount !== '' ? Number(e.creditAmount).toFixed(3) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// ─── XLSX Export Helper ───────────────────────────────────────────────────────
const INVOICE_JOURNAL_HEADER = [
  'Journal Number', 'Journal Name', 'Line Num', 'Posting Date', 'Account Type',
  'Account No', 'Description', 'Debit Amount', 'Credit Amount', 'Currency Code',
  'Exchange Rate', 'Offset Account Type', 'Offset Account', 'Invoice No', 'Document No',
  'Document Date', 'Due Date', 'Asset Trans Type', 'Posting Profile', 'Payment Mode',
  'Payment Reference', 'Number of Voucher', 'Activities', 'Country', 'Departments',
  'Project_ID', 'Property_ID',
];

function entriesToXLSX(entries: InvoiceJournalLine[]): ArrayBuffer {
  const rows = entries.map(e => [
    e.journalNumber, e.journalName, e.lineNum, e.postingDate, e.accountType,
    e.accountNo, e.description, e.debitAmount, e.creditAmount, e.currencyCode,
    e.exchangeRate, e.offsetAccountType, e.offsetAccount, e.invoiceNo, e.documentNo,
    e.documentDate, e.dueDate, e.assetTransType, e.postingProfile, e.paymentMode,
    e.paymentReference, e.numberOfVoucher, e.activities, e.country, e.departments,
    e.projectId, e.propertyId,
  ]);
  const ws = XLSX.utils.aoa_to_sheet([INVOICE_JOURNAL_HEADER, ...rows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'InvoiceJournals');
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}

// ─── Main Component ───────────────────────────────────────────────────────────
const PdfInvoiceEntryAutomation: React.FC = () => {
  const [results, setResults] = useState<FileResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [activePreview, setActivePreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const doneResults   = useMemo(() => results.filter(r => r.status === 'done'), [results]);
  const allInvoices   = useMemo(() => doneResults.map(r => r.invoice!), [doneResults]);
  const allEntries    = useMemo(() => doneResults.flatMap((r, i) => r.entries || []), [doneResults]);
  const summary       = useMemo(() => summariseInvoices(allInvoices), [allInvoices]);
  const hasResults    = doneResults.length > 0;

  // Extract text from PDF using pdfjs sequentially to avoid memory crashes
  const extractPdfText = async (file: File): Promise<string> => {
    const buf = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: buf }).promise;
    const pagesText: string[] = [];
    
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      const text = tc.items.map((item: any) => item.str || '').join(' ');
      pagesText.push(text);
    }
    
    // Free memory
    await pdf.destroy();
    
    return pagesText.join('\n');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    if (!files.length) return;
    const initial: FileResult[] = files.map(f => ({ file: f, status: 'pending' }));
    setResults(initial);
    setActivePreview(null);
  };

  const handleProcess = useCallback(async () => {
    if (!results.length) return;
    setIsLoading(true);
    setActivePreview(null);

    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      setResults(prev => prev.map((x, idx) => idx === i ? { ...x, status: 'processing' } : x));
      try {
        const text = await extractPdfText(r.file);
        if (!text.trim()) throw new Error('Could not extract text from PDF.');
        const invoice = await extractInvoiceData(text);
        const entries = generateInvoiceJournalEntries(invoice, i + 1, i);
        setResults(prev => prev.map((x, idx) => idx === i ? { ...x, status: 'done', invoice, entries } : x));
      } catch (err: any) {
        setResults(prev => prev.map((x, idx) => idx === i ? { ...x, status: 'error', error: err.message } : x));
      }
      if (i < results.length - 1) await new Promise(r => setTimeout(r, 800));
    }
    setIsLoading(false);
  }, [results]);

  const handleDownloadAll = useCallback(async () => {
    if (!allEntries.length) return;
    const zip = new JSZip();
    doneResults.forEach((r, i) => {
      if (r.entries?.length) {
        const xlsx = entriesToXLSX(r.entries);
        zip.file(r.file.name.replace(/\.pdf$/i, '.xlsx'), xlsx);
      }
    });
    const blob = await zip.generateAsync({ type: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'InvoiceJournals.zip';
    a.click();
  }, [doneResults, allEntries]);

  const handleDownloadConsolidated = useCallback(() => {
    if (!allEntries.length) return;
    const xlsx = entriesToXLSX(allEntries);
    const blob = new Blob([xlsx], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Consolidated_InvoiceJournals.xlsx';
    a.click();
  }, [allEntries]);

  const previewResult = activePreview ? results.find(r => r.file.name === activePreview) : null;

  return (
    <div>
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <ProcessIcon className="w-5 h-5 text-indigo-400" />
        <div>
          <h1 className="text-2xl font-bold text-slate-200">PDF Invoice → Journal Entries</h1>
          <p className="text-sm text-slate-400 mt-0.5">Upload any invoice PDF — AI extracts data & generates IFRS double-entry journals in KWD</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* ── Left Panel ── */}
        <div className="space-y-4">
          {/* Upload */}
          <div className="bg-dark-200 p-6 rounded-lg shadow-lg">
            <div className="flex justify-between items-center mb-3">
              <h2 className="text-lg font-semibold text-slate-200">1. Upload Invoice PDFs</h2>
              {results.length > 0 && !isLoading && (
                <button onClick={() => { setResults([]); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                  className="text-sm text-sky-400 hover:text-sky-300">Clear</button>
              )}
            </div>
            <div
              className="border-2 border-dashed border-dark-300 rounded-md p-6 text-center cursor-pointer hover:border-indigo-500 transition-colors"
              onClick={() => fileInputRef.current?.click()}
              onDrop={e => { e.preventDefault(); handleFileChange({ target: { files: e.dataTransfer.files } } as any); }}
              onDragOver={e => e.preventDefault()}
            >
              <svg className="mx-auto h-10 w-10 text-slate-500 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <p className="text-sm text-sky-400 font-medium">Click or drag & drop PDF invoices</p>
              <p className="text-xs text-slate-500 mt-1">Any invoice format — Ollama AI will parse it</p>
              <input ref={fileInputRef} type="file" multiple accept=".pdf" className="sr-only" onChange={handleFileChange} />
            </div>

            {results.length > 0 && (
              <div className="mt-4 space-y-2">
                {results.map(r => (
                  <div key={r.file.name} className="flex items-center justify-between bg-dark-300 rounded px-3 py-2 text-sm cursor-pointer hover:bg-dark-300/80"
                    onClick={() => setActivePreview(r.file.name === activePreview ? null : r.file.name)}>
                    <div className="flex items-center gap-2 truncate">
                      <StatusBadge status={r.status} />
                      <span className="text-slate-300 truncate">{r.file.name}</span>
                    </div>
                    {r.invoice && <ConfidenceBadge score={r.invoice.confidence} />}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Process Button */}
          <div className="bg-dark-200 p-4 rounded-lg shadow-lg">
            <button
              onClick={handleProcess}
              disabled={isLoading || results.length === 0}
              className="w-full flex items-center justify-center gap-2 px-6 py-3 rounded-md font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-600 disabled:cursor-not-allowed transition-colors"
            >
              {isLoading ? <SpinnerIcon className="w-5 h-5 animate-spin" /> : <ProcessIcon className="w-5 h-5" />}
              {isLoading ? 'Analyzing with Ollama AI...' : `Process ${results.length || ''} Invoice(s)`}
            </button>
          </div>

          {/* IFRS Accounting Note */}
          <div className="bg-dark-200/50 border border-indigo-900/40 rounded-lg p-4 text-xs text-slate-400 space-y-1">
            <p className="text-indigo-300 font-semibold mb-1">📋 IFRS Accounting Treatment (IAS 1)</p>
            <p>Dr. Expense Account (GL) ............. Net Amount</p>
            <p>Dr. Input VAT (21-000001) ............. Tax Amount</p>
            <p>Cr. Accounts Payable (20-000001) ...... Total KWD</p>
          </div>
        </div>

        {/* ── Right Panel ── */}
        <div className="space-y-4">
          {/* Invoice Card Preview */}
          {previewResult && <InvoiceCard result={previewResult} />}

          {/* Journal Lines Preview */}
          {previewResult?.entries && previewResult.entries.length > 0 && (
            <div className="bg-dark-200 p-4 rounded-lg shadow-lg space-y-2">
              <h3 className="text-sm font-semibold text-slate-200">Journal Lines Preview</h3>
              <JournalLinesPreview entries={previewResult.entries} />
            </div>
          )}

          {/* Summary */}
          {hasResults && !previewResult && <SummaryPanel summary={summary} />}

          {/* Download buttons */}
          {hasResults && (
            <div className="bg-dark-200 p-4 rounded-lg shadow-lg space-y-3">
              <h2 className="text-lg font-semibold text-slate-200">2. Download Results</h2>
              <p className="text-sm text-slate-400">{doneResults.length} invoice(s) processed — {allEntries.length} journal lines generated</p>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={handleDownloadAll}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-md font-semibold text-sm text-white bg-blue-600 hover:bg-blue-700 transition-colors">
                  <DownloadIcon className="w-4 h-4" /> Download ZIP
                </button>
                <button onClick={handleDownloadConsolidated}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-md font-semibold text-sm text-white bg-green-600 hover:bg-green-700 transition-colors">
                  <DownloadIcon className="w-4 h-4" /> One Sheet
                </button>
              </div>
            </div>
          )}

          {/* Empty state */}
          {!hasResults && !isLoading && results.length === 0 && (
            <div className="bg-dark-200 rounded-lg p-12 text-center text-slate-500">
              <svg className="mx-auto h-16 w-16 mb-4 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth="1" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <p className="text-lg font-semibold text-slate-400">Upload invoices to begin</p>
              <p className="text-sm mt-1">Ollama AI will extract vendor, amounts, dates and generate IFRS journal entries</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PdfInvoiceEntryAutomation;
