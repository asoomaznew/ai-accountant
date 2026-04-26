import React, { useState, useMemo, useRef } from 'react';
import JSZip from 'jszip';
import * as pdfLib from 'pdf-lib';
import { searchKeywordsInPdf, type KeywordSearchResult } from '../services/pdfService';
import FileUploader from './FileUploader';
import { MagnifyingGlassIcon, TrashIcon, PrinterIcon, XCircleIcon, SparklesIcon, DocumentMagnifyingGlassIcon } from './icons';
import { extractTextFromPdfWithPageNumbers } from '../services/pdfService';
import { getAnswerFromText } from '../services/geminiService';

interface KeywordSearchResults {
  [fileName: string]: {
    file: File;
    searchResult: KeywordSearchResult;
  };
}

interface KeywordResultCardProps {
  fileName: string;
  file: File;
  searchResult: KeywordSearchResult;
  onDownload: (file: File, pages: number[], fileName: string) => void;
}

const KeywordResultCard: React.FC<KeywordResultCardProps> = ({ fileName, file, searchResult, onDownload }) => {
  const allFoundPages = useMemo(() => {
    const pages = new Set<number>();
    Object.values(searchResult).forEach((pageArray: number[]) => {
      pageArray.forEach(p => pages.add(p));
    });
    return Array.from(pages).sort((a, b) => a - b);
  }, [searchResult]);

  const maxPage = allFoundPages.length > 0 ? Math.max(...allFoundPages) : 0;

  return (
    <div className="bg-dark-300/40 backdrop-blur-md rounded-xl border border-white/5 overflow-hidden animate-fade-in group hover:border-sky-500/30 transition-all">
      <div className="p-4 border-b border-white/5 bg-white/5 flex justify-between items-center">
        <h4 className="font-semibold text-slate-200 truncate">{fileName}</h4>
        {maxPage > 0 && (
          <button
            onClick={() => onDownload(file, Array.from({ length: maxPage }, (_, i) => i + 1), fileName)}
            className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 bg-sky-500/10 text-sky-400 rounded border border-sky-500/20 hover:bg-sky-500/20 transition-all"
          >
            Range: 1 → {maxPage}
          </button>
        )}
      </div>
      <div className="p-4 space-y-2">
        {(Object.entries(searchResult) as [string, number[]][]).map(([keyword, pages]) => {
          if (pages.length === 0) return null;
          return (
            <div key={keyword} className="flex items-center justify-between text-xs py-1 border-b border-white/5 last:border-0">
              <p className="text-slate-400">
                '<span className="text-sky-400 font-bold">{keyword}</span>' found on: <span className="text-slate-200">{pages.join(', ')}</span>
              </p>
              <button
                onClick={() => onDownload(file, pages, fileName)}
                className="text-slate-500 hover:text-sky-400 transition-colors"
                title="Extract these pages"
              >
                <PrinterIcon className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const PdfKeywordSearch: React.FC = () => {
  const [files, setFiles] = useState<File[]>([]);
  const [searchTerms, setSearchTerms] = useState('');
  const [results, setResults] = useState<KeywordSearchResults>({});
  const [isSearching, setIsSearching] = useState(false);
  const [statusText, setStatusText] = useState("Upload PDFs and enter keywords.");
  const stopSignal = useRef(false);

  const handleFilesSelected = (selectedFiles: File[]) => {
    setFiles(selectedFiles);
    setResults({});
    setStatusText(`Loaded ${selectedFiles.length} PDF(s).`);
  };

  const clearAll = () => {
    setFiles([]);
    setSearchTerms('');
    setResults({});
    setIsSearching(false);
    stopSignal.current = false;
    setStatusText("Upload PDFs and enter keywords.");
  };

  const handleSearch = async () => {
    const keywords = searchTerms.split(',').map(k => k.trim()).filter(Boolean);
    if (files.length === 0 || keywords.length === 0) return;

    setIsSearching(true);
    setResults({});
    stopSignal.current = false;
    setStatusText(`Searching in ${files.length} file(s)...`);

    const allResults: KeywordSearchResults = {};

    for (const file of files) {
      if (stopSignal.current) break;
      try {
        const searchResult = await searchKeywordsInPdf(file, keywords);
        const hasMatches = Object.values(searchResult).some(pages => pages.length > 0);
        if (hasMatches) {
          allResults[file.name] = { file, searchResult };
        }
      } catch (err) {
        console.error(`Error in ${file.name}:`, err);
      }
    }

    setResults(allResults);
    setIsSearching(false);
    setStatusText(stopSignal.current ? "Search stopped." : `Found matches in ${Object.keys(allResults).length} file(s).`);
  };

  const downloadPages = async (jobs: { file: File, pages: number[], fileName: string }[]) => {
    const zip = new JSZip();
    for (const job of jobs) {
      const arrayBuffer = await job.file.arrayBuffer();
      const pdfDoc = await pdfLib.PDFDocument.load(arrayBuffer);
      const newPdf = await pdfLib.PDFDocument.create();
      const validIndices = job.pages.filter(p => p > 0 && p <= pdfDoc.getPageCount()).map(p => p - 1);
      
      if (validIndices.length > 0) {
        const copiedPages = await newPdf.copyPages(pdfDoc, validIndices);
        copiedPages.forEach(p => newPdf.addPage(p));
        const bytes = await newPdf.save();
        zip.file(job.fileName, bytes);
      }
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `extracted_pages_${Date.now()}.zip`;
    link.click();
  };

  const handleGlobalDownload = (type: 'specific' | 'range') => {
    const jobs: { file: File, pages: number[], fileName: string }[] = [];
    Object.values(results).forEach(({ file, searchResult }) => {
      const allPages = new Set<number>();
      (Object.values(searchResult) as number[][]).forEach(p => p.forEach(pg => allPages.add(pg)));
      if (allPages.size > 0) {
        const sorted = Array.from(allPages).sort((a, b) => a - b);
        const pagesToExtract = type === 'specific' ? sorted : Array.from({ length: Math.max(...sorted) }, (_, i) => i + 1);
        jobs.push({ file, pages: pagesToExtract, fileName: file.name });
      }
    });
    downloadPages(jobs);
  };

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex items-center gap-4">
        <div className="p-1.5 bg-sky-500/10 rounded-lg border border-sky-500/20">
          <MagnifyingGlassIcon className="w-5 h-5 text-sky-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-slate-100">Keyword Extraction</h2>
          <p className="text-slate-400 text-sm">Find and extract pages containing specific terms across multiple PDFs</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4 space-y-6">
          <section className="bg-dark-200/50 backdrop-blur-xl p-6 rounded-2xl border border-white/5 space-y-4">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest">1. Source Documents</h3>
            <FileUploader onFilesSelected={handleFilesSelected} isProcessing={isSearching} />
          </section>

          <section className="bg-dark-200/50 backdrop-blur-xl p-6 rounded-2xl border border-white/5 space-y-4">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest">2. Search Terms</h3>
            <textarea
              value={searchTerms}
              onChange={e => setSearchTerms(e.target.value)}
              disabled={isSearching}
              rows={3}
              className="w-full bg-black/40 border-white/10 rounded-xl p-4 text-slate-200 text-sm focus:ring-2 focus:ring-sky-500 focus:border-transparent transition-all placeholder:text-slate-600 shadow-inner"
              placeholder="Enter keywords separated by commas (e.g., Invoice, VAT, KWD, TOTAL)"
            />
          </section>

          <div className="flex gap-3">
            <button
              onClick={handleSearch}
              disabled={isSearching || files.length === 0 || !searchTerms.trim()}
              className="flex-grow flex items-center justify-center px-6 py-4 bg-sky-600 hover:bg-sky-500 disabled:bg-slate-700 text-white font-bold rounded-xl transition-all shadow-lg shadow-sky-600/20 active:scale-[0.98]"
            >
              <MagnifyingGlassIcon className="w-5 h-5 mr-2" />
              {isSearching ? 'Searching...' : 'Scan Documents'}
            </button>
            <button
              onClick={clearAll}
              className="p-4 bg-white/5 hover:bg-white/10 text-slate-400 rounded-xl transition-all border border-white/5"
            >
              <TrashIcon className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-8">
          <div className="bg-dark-200/50 backdrop-blur-xl rounded-2xl border border-white/5 overflow-hidden flex flex-col min-h-[600px]">
            <div className="p-4 border-b border-white/10 flex justify-between items-center bg-white/5">
              <div className="flex items-center gap-4">
                <span className="text-sm font-semibold text-slate-300">Search Results</span>
                {Object.keys(results).length > 0 && (
                  <div className="flex gap-2">
                    <button onClick={() => handleGlobalDownload('specific')} className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded hover:bg-emerald-500/20">Extract Matches</button>
                    <button onClick={() => handleGlobalDownload('range')} className="text-[10px] bg-sky-500/10 text-sky-400 border border-sky-500/20 px-2 py-0.5 rounded hover:bg-sky-500/20">Extract Ranges</button>
                  </div>
                )}
              </div>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{statusText}</span>
            </div>
            <div className="flex-grow overflow-y-auto p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(Object.entries(results) as [string, { file: File, searchResult: KeywordSearchResult }][]).map(([name, data]) => (
                  <KeywordResultCard key={name} fileName={name} file={data.file} searchResult={data.searchResult} onDownload={(f, p, n) => downloadPages([{ file: f, pages: p, fileName: n }])} />
                ))}
              </div>
              {Object.keys(results).length === 0 && !isSearching && (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-4 opacity-30 mt-20">
                  <DocumentMagnifyingGlassIcon className="w-20 h-20 text-slate-500" />
                  <p className="text-lg font-bold">No results to display</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PdfKeywordSearch;
