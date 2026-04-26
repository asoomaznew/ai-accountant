import React, { useState, useCallback } from 'react';
import JSZip from 'jszip';
import { RenameMethod, type ProcessedFile, FileProcessStatus, type LogEntry } from '../types';
import FileUploader from './FileUploader';
import SettingsPanel from './SettingsPanel';
import ActionButtons from './ActionButtons';
import ResultsTable from './ResultsTable';
import LogArea from './LogArea';
import { extractTextFromPdfWithPageNumbers } from '../services/pdfService';
import { extractTextFromExcel } from '../services/excelService';
import { getNewFilename } from '../services/renameService';
import { Cog6ToothIcon, DocumentMagnifyingGlassIcon } from './icons';

const FileRenamer: React.FC = () => {
  const [results, setResults] = useState<ProcessedFile[]>([]);
  const [renameMethod, setRenameMethod] = useState<RenameMethod>(RenameMethod.AI);
  const [customPattern, setCustomPattern] = useState<string>("Invoice No:\\s*([A-Z0-9-]+)");
  const [aiInstructions, setAiInstructions] = useState<string>("From the document text, find the primary identifier such as an invoice number, account number, or reference ID. The filename should be clean and not contain spaces or special characters, use hyphens instead.");
  const [aiSuffix, setAiSuffix] = useState<string>('from 1-July to 20-july-2025');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const addLog = (message: string, type: 'info' | 'error' | 'success' = 'info') => {
    setLogs(prev => [...prev, { id: Date.now() + Math.random(), message, type }]);
  };

  const handleFilesSelected = (files: File[]) => {
    if (files.length === 0) return;
    const newResults: ProcessedFile[] = files.map(file => ({
      id: `${file.name}-${file.lastModified}`,
      originalFile: file,
      originalName: file.name,
      newName: '',
      status: FileProcessStatus.Idle,
    }));
    setResults(newResults);
    setLogs([]);
    addLog(`Loaded ${files.length} file(s). Ready for intelligent renaming.`);
  };

  const clearAll = () => {
    setResults([]);
    setLogs([]);
  };

  const extractTextFromFile = async (file: File): Promise<string> => {
    const fileName = file.name.toLowerCase();
    const fileType = file.type;

    if (fileType === 'application/pdf' || fileName.endsWith('.pdf')) {
      return extractTextFromPdfWithPageNumbers(file).then(pages => pages.map(p => p.text).join('\n'));
    }

    const spreadsheetExtensions = ['.xls', '.xlsx', '.csv'];
    if (spreadsheetExtensions.some(ext => fileName.endsWith(ext))) {
      return extractTextFromExcel(file);
    }

    throw new Error(`Unsupported file type: ${file.name}`);
  };

  const processFiles = useCallback(async (previewOnly: boolean) => {
    if (results.length === 0) {
      addLog("No files to process.", "error");
      return;
    }

    setIsProcessing(true);
    addLog(`Starting ${previewOnly ? 'preview' : 'processing'}...`);

    const updatedResults = [...results];

    for (let i = 0; i < updatedResults.length; i++) {
      const result = updatedResults[i];
      result.status = FileProcessStatus.Processing;
      setResults([...updatedResults]);

      try {
        const text = await extractTextFromFile(result.originalFile);
        const newName = await getNewFilename(text, renameMethod, { customPattern, aiInstructions, aiSuffix });

        if (newName) {
          const extension = result.originalName.split('.').pop();
          result.newName = `${newName}.${extension}`;
          result.status = FileProcessStatus.Success;
          addLog(`Success: ${result.originalName} → ${result.newName}`, 'success');
        } else {
          result.status = FileProcessStatus.NoMatch;
          addLog(`No identifier found in: ${result.originalName}`, 'error');
        }
      } catch (error) {
        result.status = FileProcessStatus.Error;
        result.message = error instanceof Error ? error.message : "Error";
        addLog(`Error in ${result.originalName}: ${result.message}`, 'error');
      }

      setResults([...updatedResults]);
      if (i < updatedResults.length - 1) await new Promise(r => setTimeout(r, 800));
    }

    setIsProcessing(false);
    addLog("Intelligent renaming complete.");

    if (!previewOnly) {
      handleDownloadZip(updatedResults);
    }
  }, [results, renameMethod, customPattern, aiInstructions, aiSuffix]);

  const handleDownloadZip = async (currentResults: ProcessedFile[]) => {
    const filesToZip = currentResults.filter(r => r.status === FileProcessStatus.Success);
    if (filesToZip.length === 0) return;

    const zip = new JSZip();
    const nameCounts: { [key: string]: number } = {};

    for (const result of filesToZip) {
      let finalName = result.newName;
      if (nameCounts[finalName] != null) {
        const count = nameCounts[finalName];
        const parts = finalName.split('.');
        const ext = parts.pop();
        finalName = `${parts.join('.')}_${count}.${ext}`;
        nameCounts[result.newName]++;
      } else {
        nameCounts[result.newName] = 1;
      }
      zip.file(finalName, result.originalFile);
    }

    const content = await zip.generateAsync({ type: "blob" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(content);
    link.download = `renamed_accounting_files_${Date.now()}.zip`;
    link.click();
  };

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex items-center gap-4">
        <div className="p-1.5 bg-emerald-500/10 rounded-lg border border-emerald-500/20">
          <Cog6ToothIcon className="w-5 h-5 text-emerald-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-slate-100">Intelligent File Renamer</h2>
          <p className="text-slate-400 text-sm">Automatically organize files based on content using AI or Regex patterns</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4 space-y-6">
          <section className="bg-dark-200/50 backdrop-blur-xl p-6 rounded-2xl border border-white/5 space-y-4">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest">1. Upload Files</h3>
            <FileUploader onFilesSelected={handleFilesSelected} isProcessing={isProcessing} />
          </section>

          <section className="bg-dark-200/50 backdrop-blur-xl p-6 rounded-2xl border border-white/5 space-y-4">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest">2. Intelligence Settings</h3>
            <SettingsPanel
              renameMethod={renameMethod}
              setRenameMethod={setRenameMethod}
              customPattern={customPattern}
              setCustomPattern={setCustomPattern}
              aiInstructions={aiInstructions}
              setAiInstructions={setAiInstructions}
              aiSuffix={aiSuffix}
              setAiSuffix={setAiSuffix}
              isProcessing={isProcessing}
            />
          </section>

          <section className="bg-dark-200/50 backdrop-blur-xl p-6 rounded-2xl border border-white/5">
            <ActionButtons
              onPreview={() => processFiles(true)}
              onDownload={() => processFiles(false)}
              onClear={clearAll}
              isProcessing={isProcessing}
              hasFiles={results.length > 0}
            />
          </section>
        </div>

        <div className="lg:col-span-8 flex flex-col h-full">
          <div className="bg-dark-200/50 backdrop-blur-xl rounded-2xl border border-white/5 overflow-hidden flex flex-col min-h-[600px]">
            <div className="flex-grow overflow-y-auto">
              <ResultsTable results={results} />
              {results.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-4 opacity-30 mt-40">
                  <DocumentMagnifyingGlassIcon className="w-20 h-20 text-slate-500" />
                  <p className="text-lg font-bold">No files loaded</p>
                </div>
              )}
            </div>
            <div className="border-t border-white/10 bg-black/40">
              <LogArea logs={logs} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FileRenamer;
