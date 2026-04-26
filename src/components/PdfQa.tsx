import React, { useState } from 'react';
import { extractTextFromPdfWithPageNumbers } from '../services/pdfService';
import { getAnswerFromText } from '../services/geminiService';
import FileUploader from './FileUploader';
import { DocumentMagnifyingGlassIcon, TrashIcon, PrinterIcon, SparklesIcon } from './icons';
import * as pdfjsLib from 'pdfjs-dist';

interface QaResult {
  fileName: string;
  file: File;
  question: string;
  answer: string;
  pages: number[];
}

interface QaResultCardProps {
  result: QaResult;
  onPrint: (file: File, pages: number[], fileName: string) => void;
}

const QaResultCard: React.FC<QaResultCardProps> = ({ result, onPrint }) => {
  return (
    <div className="bg-dark-300/50 backdrop-blur-md rounded-xl border border-white/10 hover:border-white/20 transition-all duration-300 animate-fade-in group overflow-hidden">
      <div className="bg-white/5 p-4 border-b border-white/10 flex justify-between items-center">
        <h4 className="font-semibold text-slate-200 truncate">{result.fileName}</h4>
      </div>
      <div className="p-5 space-y-4">
        <div className="space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-sky-400/70">Your Question</p>
          <p className="text-slate-200 font-medium">"{result.question}"</p>
        </div>
        <div className="space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-400/70">Gemini's Answer</p>
          <p className="text-slate-300 text-sm leading-relaxed whitespace-pre-wrap bg-black/20 p-3 rounded-lg border border-white/5">
            {result.answer}
          </p>
        </div>
        {result.pages.length > 0 && (
          <div className="pt-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Source Pages:</span>
                <span className="text-xs font-mono text-sky-400 bg-sky-400/10 px-2 py-0.5 rounded">{result.pages.join(', ')}</span>
              </div>
              <button
                onClick={() => onPrint(result.file, result.pages, result.fileName)}
                className="flex items-center text-xs px-3 py-1.5 bg-sky-600/20 text-sky-400 rounded-lg hover:bg-sky-600/30 border border-sky-400/20 transition-all active:scale-95"
                title="Print cited pages"
              >
                <PrinterIcon className="w-3.5 h-3.5 mr-1.5" /> 
                Print Cited
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const PdfQa: React.FC = () => {
  const [files, setFiles] = useState<File[]>([]);
  const [question, setQuestion] = useState('');
  const [results, setResults] = useState<QaResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [statusText, setStatusText] = useState("Upload PDFs and ask a question to begin.");

  const handleFilesSelected = (selectedFiles: File[]) => {
    setFiles(selectedFiles);
    setResults([]);
    setStatusText(`Loaded ${selectedFiles.length} PDF(s).`);
  };

  const clearAll = () => {
    setFiles([]);
    setQuestion('');
    setResults([]);
    setIsSearching(false);
    setStatusText("Upload PDFs and ask a question to begin.");
  };

  const handleAsk = async () => {
    if (files.length === 0 || !question.trim()) {
      setStatusText("Please select files and ask a question.");
      return;
    }
    setIsSearching(true);
    setResults([]);

    const allResults: QaResult[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setStatusText(`Analyzing ${file.name} (${i + 1}/${files.length})...`);

      try {
        const pagesText = await extractTextFromPdfWithPageNumbers(file);
        if (pagesText.length === 0) throw new Error("No text found in PDF.");
        
        const { answer, pages } = await getAnswerFromText(pagesText, question);

        allResults.push({
          fileName: file.name,
          file,
          question,
          answer,
          pages,
        });
      } catch (error) {
        console.error(`Error processing ${file.name}:`, error);
        allResults.push({
          fileName: file.name,
          file,
          question,
          answer: `Error: ${error instanceof Error ? error.message : 'Unknown processing error'}`,
          pages: []
        });
      }

      setResults([...allResults]);
      if (i < files.length - 1) await new Promise(r => setTimeout(r, 1000));
    }

    setIsSearching(false);
    setStatusText(`Analysis complete for ${allResults.length} file(s).`);
  };

  const handlePrint = async (file: File, pages: number[], fileName: string) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head>
          <title>Printing - ${fileName}</title>
          <style>
            @media print { canvas { width: 100%; page-break-after: always; } #loader { display: none; } }
            body { margin: 0; background: #0f172a; color: white; display: flex; flex-direction: column; align-items: center; font-family: sans-serif; }
            #loader { position: fixed; inset: 0; background: rgba(0,0,0,0.8); display: flex; items: center; justify-content: center; font-size: 1.5rem; z-index: 10; }
            canvas { margin: 10px; border-radius: 8px; box-shadow: 0 4px 20px rgba(0,0,0,0.5); }
          </style>
        </head>
        <body>
          <div id="loader">Processing Pages...</div>
          <div id="container"></div>
        </body>
      </html>
    `);
    printWindow.document.close();

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const container = printWindow.document.getElementById('container')!;

    for (const pageNum of pages) {
      if (pageNum > 0 && pageNum <= pdf.numPages) {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = printWindow.document.createElement('canvas');
        const context = canvas.getContext('2d')!;
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        await page.render({ canvasContext: context, viewport, canvas } as any).promise;
        container.appendChild(canvas);
      }
    }

    printWindow.document.getElementById('loader')!.style.display = 'none';
    printWindow.focus();
    printWindow.print();
  };

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex items-center gap-4 mb-2">
        <div className="p-1.5 bg-indigo-500/10 rounded-lg border border-indigo-500/20">
          <DocumentMagnifyingGlassIcon className="w-5 h-5 text-indigo-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-slate-100">PDF Q&A Assistant</h2>
          <p className="text-slate-400 text-sm">Ask complex questions about multiple PDFs using Gemini AI</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4 space-y-6">
          <section className="bg-dark-200/50 backdrop-blur-xl p-6 rounded-2xl border border-white/5 space-y-4">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest flex items-center">
              <span className="w-6 h-6 rounded-full bg-white/5 flex items-center justify-center text-[10px] mr-2">1</span>
              Source Documents
            </h3>
            <FileUploader 
              onFilesSelected={handleFilesSelected} 
              isProcessing={isSearching} 
              acceptedMimeTypes={['application/pdf']} 
              acceptedExtensions={['.pdf']} 
              description="Upload PDFs for analysis" 
            />
            {files.length > 0 && (
              <div className="bg-black/20 rounded-lg p-3 border border-white/5 max-h-32 overflow-y-auto">
                <ul className="space-y-1">
                  {files.map(f => <li key={f.name} className="text-xs text-slate-400 truncate flex items-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-sky-500 mr-2" /> {f.name}
                  </li>)}
                </ul>
              </div>
            )}
          </section>

          <section className="bg-dark-200/50 backdrop-blur-xl p-6 rounded-2xl border border-white/5 space-y-4">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest flex items-center">
              <span className="w-6 h-6 rounded-full bg-white/5 flex items-center justify-center text-[10px] mr-2">2</span>
              Intelligent Query
            </h3>
            <textarea
              value={question}
              onChange={e => setQuestion(e.target.value)}
              disabled={isSearching}
              rows={4}
              className="w-full bg-black/40 border-white/10 rounded-xl p-4 text-slate-200 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder:text-slate-600 shadow-inner"
              placeholder="e.g., What is the total VAT across all these invoices? Summarize the payment terms."
            />
          </section>

          <div className="flex gap-3">
            <button
              onClick={handleAsk}
              disabled={isSearching || files.length === 0 || !question.trim()}
              className="flex-grow flex items-center justify-center px-6 py-4 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white font-bold rounded-xl transition-all shadow-lg shadow-indigo-600/20 active:scale-[0.98]"
            >
              <SparklesIcon className="w-5 h-5 mr-2" />
              {isSearching ? 'Analyzing...' : 'Ask Gemini'}
            </button>
            <button
              onClick={clearAll}
              className="p-4 bg-white/5 hover:bg-white/10 text-slate-400 rounded-xl transition-all border border-white/5"
              title="Clear All"
            >
              <TrashIcon className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col h-full">
          <div className="bg-dark-200/50 backdrop-blur-xl rounded-2xl border border-white/5 overflow-hidden flex flex-col min-h-[600px]">
            <div className="p-4 border-b border-white/10 flex justify-between items-center bg-white/5">
              <span className="text-sm font-semibold text-slate-300">Analysis Results</span>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{statusText}</span>
            </div>
            <div className="flex-grow overflow-y-auto p-6 space-y-6">
              {results.length === 0 && !isSearching && (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-4 opacity-30">
                  <DocumentMagnifyingGlassIcon className="w-20 h-20 text-slate-500" />
                  <div>
                    <p className="text-lg font-bold">Waiting for input</p>
                    <p className="text-sm">Results from Gemini AI will appear here</p>
                  </div>
                </div>
              )}
              {isSearching && results.length === 0 && (
                <div className="flex flex-col items-center justify-center h-full space-y-4">
                  <div className="w-12 h-12 border-4 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin" />
                  <p className="text-slate-400 font-medium animate-pulse">Consulting the AI knowledge base...</p>
                </div>
              )}
              <div className="grid grid-cols-1 gap-6">
                {results.map((res, i) => <QaResultCard key={i} result={res} onPrint={handlePrint} />)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PdfQa;
