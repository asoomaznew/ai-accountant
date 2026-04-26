/**
 * aiProviderContext.ts — Global AI Provider State
 *
 * Manages which local AI backend is active: 'ollama' | 'lmstudio'
 * All services call getActiveProvider() to route requests correctly.
 *
 * The selected provider is persisted to localStorage so it survives page reloads.
 */

export type AIProvider = 'ollama' | 'lmstudio';

const STORAGE_KEY = 'ai_accountant_provider';

let _activeProvider: AIProvider = (() => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ollama' || saved === 'lmstudio') return saved;
  } catch {}
  return 'ollama'; // safe default until auto-detect runs
})();

const _listeners: Set<(p: AIProvider) => void> = new Set();

export const getActiveProvider = (): AIProvider => _activeProvider;

export const setActiveProvider = (provider: AIProvider, persist = true): void => {
  _activeProvider = provider;
  if (persist) {
    try { localStorage.setItem(STORAGE_KEY, provider); } catch {}
  }
  _listeners.forEach(fn => fn(provider));
};

/** Subscribe to provider changes. Returns an unsubscribe function. */
export const subscribeToProvider = (fn: (p: AIProvider) => void): (() => void) => {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
};

/**
 * Auto-detect whichever AI backend is currently running.
 * Runs on app startup. Does NOT override a user-saved preference.
 */
export const autoDetectProvider = async (): Promise<AIProvider> => {
  const userSaved = (() => {
    try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
  })();

  // If the user explicitly chose a provider, verify it's still alive
  if (userSaved === 'ollama' || userSaved === 'lmstudio') {
    const endpoint = userSaved === 'ollama'
      ? '/api/ollama/api/tags'
      : '/api/lmstudio/v1/models';
    const alive = await fetch(endpoint, { signal: AbortSignal.timeout(3000) })
      .then(r => r.ok)
      .catch(() => false);
    if (alive) {
      setActiveProvider(userSaved, false);
      return userSaved;
    }
    // saved provider is down — fall through to auto-detect
  }

  // Probe both in parallel
  const [ollamaOk, lmOk] = await Promise.all([
    fetch('/api/ollama/api/tags', { signal: AbortSignal.timeout(3000) })
      .then(r => r.ok).catch(() => false),
    fetch('/api/lmstudio/v1/models', { signal: AbortSignal.timeout(3000) })
      .then(r => r.ok).catch(() => false),
  ]);

  const detected: AIProvider = lmOk && !ollamaOk ? 'lmstudio' : 'ollama';
  setActiveProvider(detected, false); // auto-detected — don't overwrite user pref
  return detected;
};
