/**
 * geminiService.ts — Unified AI service façade
 *
 * Routes all AI calls to the active local provider:
 *   - 'ollama'   → http://localhost:11434  (proxied at /api/ollama)
 *   - 'lmstudio' → http://localhost:1234   (proxied at /api/lmstudio)
 *
 * KWD/IFRS: All prompts use 3-decimal precision for Kuwaiti Dinar.
 */

import {
  getMedicalStatementFilenameFromOllama,
  generateOllamaText,
  generateOllamaJson,
} from './ollamaService';
import {
  generateLMStudioText,
  generateLMStudioJson,
} from './lmStudioService';
import { getActiveProvider } from './aiProviderContext';

// ─── Unified dispatch helpers ─────────────────────────────────────────────────

export const generateText = async (prompt: string): Promise<string> => {
  return getActiveProvider() === 'lmstudio'
    ? generateLMStudioText(prompt)
    : generateOllamaText(prompt);
};

export const generateJson = async <T>(prompt: string): Promise<T> => {
  return getActiveProvider() === 'lmstudio'
    ? generateLMStudioJson<T>(prompt)
    : generateOllamaJson<T>(prompt);
};

// ─── File Naming ──────────────────────────────────────────────────────────────

export const getAiName = async (text: string, instructions: string): Promise<string | null> => {
  const prompt = `${instructions}\n\nDocument text:\n${text.substring(0, 8000)}\n\nReturn ONLY the filename string, nothing else.`;
  try {
    const result = await generateText(prompt);
    return result.trim() || null;
  } catch {
    return null;
  }
};

export const getMedicalStatementFilename = async (text: string): Promise<string | null> => {
  // Medical statement extraction always tries active provider first, falls back to Ollama
  if (getActiveProvider() === 'lmstudio') {
    const prompt = `From the medical statement text below, extract:
{ "name": "Patient/Clinic", "accountNumber": "Full No", "toDate": "DD-MMM" }
Return ONLY valid JSON.
Text: ${text.substring(0, 5000)}`;
    try {
      const parsed = await generateLMStudioJson<{ name?: string; accountNumber?: string; toDate?: string }>(prompt);
      if (!parsed.name || !parsed.accountNumber || !parsed.toDate) return null;
      return `${parsed.name}-${parsed.accountNumber.slice(-4)}-${parsed.toDate}`;
    } catch {
      // fall through to Ollama
    }
  }
  return getMedicalStatementFilenameFromOllama(text);
};

export const getShortenedSuffix = async (suffixText: string): Promise<string> => {
  const prompt = `Shorten this date/period text to a compact filename-safe format (e.g. "Jul-Dec25"). Return ONLY the shortened text:\n${suffixText}`;
  try {
    const result = await generateText(prompt);
    return result.trim() || suffixText;
  } catch {
    return suffixText;
  }
};

// ─── PDF Q&A ──────────────────────────────────────────────────────────────────

export const getAnswerFromText = async (
  pagesText: { pageNum: number; text: string }[],
  question: string,
): Promise<{ answer: string; pages: number[] }> => {
  const context = pagesText
    .map(p => `[Page ${p.pageNum}]\n${p.text}`)
    .join('\n\n')
    .substring(0, 30000);

  const prompt = `You are a document analysis assistant. Answer the question based on the document pages below.
Return a JSON object: { "answer": "your answer here", "pages": [list of relevant page numbers] }
Return ONLY the JSON, no markdown.

Question: ${question}

Document:
${context}`;

  try {
    const parsed = await generateJson<{ answer: string; pages: number[] }>(prompt);
    return {
      answer: parsed?.answer || 'No answer found.',
      pages:  Array.isArray(parsed?.pages) ? parsed.pages : [],
    };
  } catch (err) {
    return {
      answer: `Error: ${err instanceof Error ? err.message : 'Unknown error'}`,
      pages:  [],
    };
  }
};
