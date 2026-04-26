/**
 * AIProviderSwitcher.tsx
 * 
 * Live-switching control between Ollama and LM Studio.
 * Shows real-time health status of each backend.
 * Persists selection to localStorage.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  getActiveProvider,
  setActiveProvider,
  subscribeToProvider,
  type AIProvider,
} from '../services/aiProviderContext';
import { getLMStudioModels } from '../services/lmStudioService';
import { getDefaultOllamaModel } from '../services/ollamaService';

type ProviderStatus = 'checking' | 'online' | 'offline';

interface ProviderInfo {
  id: AIProvider;
  label: string;
  sublabel: string;
  port: number;
  color: string;
  accentClass: string;
  ringClass: string;
  bgClass: string;
}

const PROVIDERS: ProviderInfo[] = [
  {
    id: 'ollama',
    label: 'Ollama',
    sublabel: 'localhost:11434',
    port: 11434,
    color: '#38bdf8',
    accentClass: 'text-sky-400',
    ringClass: 'ring-sky-500',
    bgClass: 'bg-sky-500/10 border-sky-500/30',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio',
    sublabel: 'localhost:1234',
    port: 1234,
    color: '#a855f7',
    accentClass: 'text-purple-400',
    ringClass: 'ring-purple-500',
    bgClass: 'bg-purple-500/10 border-purple-500/30',
  },
];

const StatusDot: React.FC<{ status: ProviderStatus }> = ({ status }) => {
  if (status === 'checking')
    return <span className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />;
  if (status === 'online')
    return <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />;
  return <span className="w-2 h-2 rounded-full bg-red-500/60" />;
};

const AIProviderSwitcher: React.FC = () => {
  const [active, setActive] = useState<AIProvider>(getActiveProvider());
  const [statuses, setStatuses] = useState<Record<AIProvider, ProviderStatus>>({
    ollama: 'checking',
    lmstudio: 'checking',
  });
  const [models, setModels] = useState<Record<AIProvider, string>>({
    ollama: '—',
    lmstudio: '—',
  });

  const checkHealth = useCallback(async () => {
    setStatuses({ ollama: 'checking', lmstudio: 'checking' });

    // Ollama
    getDefaultOllamaModel()
      .then(m => {
        setStatuses(s => ({ ...s, ollama: 'online' }));
        setModels(mdl => ({ ...mdl, ollama: m }));
      })
      .catch(() => setStatuses(s => ({ ...s, ollama: 'offline' })));

    // LM Studio
    getLMStudioModels()
      .then(ms => {
        if (ms.length > 0) {
          setStatuses(s => ({ ...s, lmstudio: 'online' }));
          setModels(mdl => ({ ...mdl, lmstudio: ms[0].id }));
        } else {
          setStatuses(s => ({ ...s, lmstudio: 'offline' }));
        }
      })
      .catch(() => setStatuses(s => ({ ...s, lmstudio: 'offline' })));
  }, []);

  useEffect(() => {
    checkHealth();
    const unsub = subscribeToProvider(setActive);
    const interval = setInterval(checkHealth, 30000); // re-check every 30s
    return () => {
      unsub();
      clearInterval(interval);
    };
  }, [checkHealth]);

  const handleSwitch = (id: AIProvider) => {
    setActiveProvider(id);
    setActive(id);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
          AI Backend
        </p>
        <button
          onClick={checkHealth}
          className="text-[10px] font-bold text-slate-600 hover:text-sky-400 transition-colors uppercase tracking-widest"
        >
          ↺ Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {PROVIDERS.map(p => {
          const isActive = active === p.id;
          const status = statuses[p.id];
          const model = models[p.id];

          return (
            <button
              key={p.id}
              onClick={() => handleSwitch(p.id)}
              disabled={status === 'offline'}
              className={[
                'flex flex-col items-start gap-2 p-3 rounded-xl border transition-all duration-200',
                isActive
                  ? `${p.bgClass} ring-1 ${p.ringClass} shadow-lg`
                  : 'bg-white/3 border-white/5 hover:border-white/10',
                status === 'offline' ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
              ].join(' ')}
            >
              <div className="flex items-center justify-between w-full">
                <span className={`text-sm font-black ${isActive ? p.accentClass : 'text-slate-400'}`}>
                  {p.label}
                </span>
                <StatusDot status={status} />
              </div>
              <span className="text-[9px] font-mono text-slate-600">{p.sublabel}</span>
              <span
                className="text-[9px] font-bold truncate w-full text-left"
                style={{ color: isActive ? p.color : '#475569' }}
                title={model}
              >
                {status === 'checking' ? 'Checking...' : status === 'offline' ? 'Not Running' : model}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default AIProviderSwitcher;
