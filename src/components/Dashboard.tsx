import React from 'react';
import { SparklesIcon, ProcessIcon, MagnifyingGlassIcon, DocumentMagnifyingGlassIcon, Cog6ToothIcon } from './icons';

interface StatCardProps {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  color: string;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, icon, color }) => (
  <div className="bg-dark-200/40 backdrop-blur-xl p-6 rounded-2xl border border-white/5 hover:border-white/10 transition-all group">
    <div className="flex items-start justify-between">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">{label}</p>
        <p className="text-3xl font-bold text-slate-100">{value}</p>
      </div>
      <div className={`p-3 rounded-xl bg-${color}-500/10 text-${color}-400 group-hover:scale-110 transition-transform`}>
        {icon}
      </div>
    </div>
  </div>
);

interface FeatureCardProps {
  title: string;
  description: string;
  icon: React.ReactNode;
  onClick: () => void;
  color: string;
}

const FeatureCard: React.FC<FeatureCardProps> = ({ title, description, icon, onClick, color }) => (
  <button 
    onClick={onClick}
    className="bg-dark-200/40 backdrop-blur-xl p-8 rounded-3xl border border-white/5 hover:border-white/20 transition-all text-left group flex flex-col items-start space-y-4 hover:shadow-2xl hover:shadow-black/50"
  >
    <div className={`p-4 rounded-2xl bg-${color}-500/10 text-${color}-400 group-hover:rotate-12 transition-transform`}>
      {icon}
    </div>
    <div>
      <h3 className="text-xl font-bold text-slate-100 group-hover:text-white transition-colors">{title}</h3>
      <p className="text-slate-400 text-sm mt-2 leading-relaxed">{description}</p>
    </div>
    <div className="pt-4 w-full flex justify-end">
      <div className={`w-10 h-10 rounded-full bg-${color}-500/10 flex items-center justify-center text-${color}-400 group-hover:w-full transition-all duration-300 overflow-hidden`}>
        <span className="opacity-0 group-hover:opacity-100 whitespace-nowrap px-4 font-bold text-xs uppercase tracking-widest">Launch Module</span>
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
        </svg>
      </div>
    </div>
  </button>
);

const Dashboard: React.FC<{ setMode: (mode: any) => void }> = ({ setMode }) => {
  return (
    <div className="space-y-12 animate-fade-in">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-4xl md:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-sky-400 via-indigo-400 to-purple-500 tracking-tight">
            AI Accountant <span className="text-slate-700 font-light">v2</span>
          </h1>
          <p className="text-slate-400 text-lg font-medium">Digital Accounting Specialist — Kuwait Edition (KWD)</p>
        </div>
        <div className="flex items-center gap-2 bg-dark-200/50 backdrop-blur-md px-4 py-2 rounded-full border border-white/5">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Local Server Active</span>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard label="Currency Standard" value="KWD" icon={<SparklesIcon className="w-6 h-6" />} color="sky" />
        <StatCard label="Precision" value="3 Decimals" icon={<Cog6ToothIcon className="w-6 h-6" />} color="indigo" />
        <StatCard label="AI Core" value="Ollama" icon={<ProcessIcon className="w-6 h-6" />} color="purple" />
        <StatCard label="Compliance" value="IFRS" icon={<DocumentMagnifyingGlassIcon className="w-6 h-6" />} color="emerald" />
      </div>

      <div className="space-y-6">
        <h2 className="text-sm font-bold text-slate-500 uppercase tracking-[0.2em] ml-1">Core Modules</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          <FeatureCard 
            title="Invoice Entry Automation" 
            description="Process PDF invoices with AI to extract vendor data and generate IFRS-compliant journal entries in KWD."
            icon={<ProcessIcon className="w-8 h-8" />}
            color="indigo"
            onClick={() => setMode('invoice_entry')}
          />
          <FeatureCard 
            title="Merchant Bank Reports" 
            description="Automate accounting entries for KIB bank statements and merchant POS reports with 100% accuracy."
            icon={<SparklesIcon className="w-8 h-8" />}
            color="sky"
            onClick={() => setMode('entry')}
          />
          <FeatureCard 
            title="Warba Journal Automation" 
            description="Specialized automation for Warba Bank statements, mapping transactions directly to your ledger."
            icon={<DocumentMagnifyingGlassIcon className="w-8 h-8" />}
            color="purple"
            onClick={() => setMode('warba_entry')}
          />
          <FeatureCard 
            title="Intelligent File Renamer" 
            description="Organize your financial document library by automatically renaming files using AI extraction or patterns."
            icon={<Cog6ToothIcon className="w-8 h-8" />}
            color="emerald"
            onClick={() => setMode('rename')}
          />
          <FeatureCard 
            title="PDF Q&A Assistant" 
            description="Consult with Gemini AI about any financial document. Get instant answers with page citations."
            icon={<MagnifyingGlassIcon className="w-8 h-8" />}
            color="pink"
            onClick={() => setMode('search')}
          />
          <FeatureCard 
            title="Keyword Extractor" 
            description="Bulk search across multiple PDFs to find and extract specific transaction records or terms."
            icon={<DocumentMagnifyingGlassIcon className="w-8 h-8" />}
            color="amber"
            onClick={() => setMode('keyword_search')}
          />
        </div>
      </div>

      <footer className="pt-12 border-t border-white/5 text-center">
        <p className="text-slate-500 text-xs">Developed by Haitham Soliman Abdou — Optimized for Apple Silicon M4</p>
      </footer>
    </div>
  );
};

export default Dashboard;
