import React, { useState, useEffect } from 'react';
import AIProviderSwitcher from './components/AIProviderSwitcher';
import MerchantEntryAutomation from './components/MerchantEntryAutomation';
import WarbaEntryAutomation from './components/WarbaEntryAutomation';
import PdfInvoiceEntryAutomation from './components/PdfInvoiceEntryAutomation';
import FileRenamer from './components/FileRenamer';
import PdfQa from './components/PdfQa';
import PdfKeywordSearch from './components/PdfKeywordSearch';
import { Cog6ToothIcon, XIcon, ExternalLinkIcon, AlertTriangleIcon, SparklesIcon } from './components/icons';
import { autoDetectProvider } from './services/aiProviderContext';

type AppMode = 'entry' | 'rename' | 'warba_entry' | 'keyword_search' | 'search' | 'invoice_entry' | 'settings';

// ─── Tab definition ────────────────────────────────────────────────────────────
const TABS: { id: AppMode; label: string; external?: boolean }[] = [
  { id: 'entry',         label: 'Entry Automation' },
  { id: 'rename',        label: 'AI File Renamer' },
  { id: 'warba_entry',   label: 'Warba Journal Automation' },
  { id: 'keyword_search',label: 'PDF Keyword Search' },
  { id: 'search',        label: 'PDF Q&A' },
  { id: 'invoice_entry', label: 'Invoice Parser' },
];

// ─── Settings / AI Modal ───────────────────────────────────────────────────────
const SettingsModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="app-card w-full max-w-md p-8 space-y-6"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-bold text-white">AI Backend Settings</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        <AIProviderSwitcher />

        <div className="pt-4 border-t border-white/5 space-y-3 text-sm text-slate-400">
          <p>
            The app auto-detects whichever local AI backend is running —{' '}
            <span className="text-sky-400 font-semibold">Ollama</span> or{' '}
            <span className="text-purple-400 font-semibold">LM Studio</span>.
          </p>
          <div className="flex gap-4 pt-1">
            <a
              href="https://ollama.com"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-sky-400 hover:underline font-semibold"
            >
              Get Ollama <ExternalLinkIcon className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://lmstudio.ai"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-purple-400 hover:underline font-semibold"
            >
              Get LM Studio <ExternalLinkIcon className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── Tab Bar ───────────────────────────────────────────────────────────────────
const TabBar: React.FC<{
  active: AppMode;
  onSelect: (m: AppMode) => void;
  onSettings: () => void;
}> = ({ active, onSelect, onSettings }) => (
  <div className="tab-bar">
    <div className="tab-bar-inner">
      {TABS.map(tab => (
        <button
          key={tab.id}
          onClick={() => onSelect(tab.id)}
          className={`tab-btn ${active === tab.id ? 'tab-btn-active' : ''}`}
        >
          {tab.label}
        </button>
      ))}
      <button
        onClick={onSettings}
        className="tab-btn tab-btn-settings ml-auto"
        title="AI Backend Settings"
      >
        <Cog6ToothIcon className="w-4 h-4 mr-1.5" />
        AI Settings
      </button>
    </div>
  </div>
);

// ─── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const [mode, setMode] = useState<AppMode>('entry');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAiMissing, setIsAiMissing] = useState(false);

  useEffect(() => {
    autoDetectProvider().then(provider => {
      fetch(provider === 'ollama' ? '/api/ollama/api/tags' : '/api/lmstudio/v1/models')
        .then(r => setIsAiMissing(!r.ok))
        .catch(() => setIsAiMissing(true));
    });
  }, []);

  return (
    <div className="app-root">
      {/* ── Header ── */}
      <header className="app-header">
        <div className="flex items-center justify-center gap-3 mb-2">
          <SparklesIcon className="w-5 h-5 text-sky-400" />
          <h1 className="header-title">AI File Tools</h1>
        </div>
        <p className="header-subtitle">
          Intelligently rename files, search PDFs, or automate journal entries.
        </p>
      </header>

      {/* ── Tab Navigation ── */}
      <TabBar active={mode} onSelect={setMode} onSettings={() => setIsSettingsOpen(true)} />

      {/* ── AI Missing Banner ── */}
      {isAiMissing && (
        <div className="ai-banner">
          <AlertTriangleIcon className="w-4 h-4 text-yellow-400 flex-shrink-0" />
          <span>
            No local AI detected. Start{' '}
            <strong>Ollama</strong> or <strong>LM Studio</strong> for AI features.
          </span>
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="ml-auto text-xs font-bold text-yellow-300 underline underline-offset-2 hover:text-white transition-colors"
          >
            Setup
          </button>
        </div>
      )}

      {/* ── Page Content ── */}
      <main className="app-main">
        <div className="page-content animate-fade-in" key={mode}>
          {mode === 'entry'          && <MerchantEntryAutomation />}
          {mode === 'warba_entry'    && <WarbaEntryAutomation />}
          {mode === 'invoice_entry'  && <PdfInvoiceEntryAutomation />}
          {mode === 'rename'         && <FileRenamer />}
          {mode === 'search'         && <PdfQa />}
          {mode === 'keyword_search' && <PdfKeywordSearch />}
        </div>
      </main>

      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </div>
  );
}
