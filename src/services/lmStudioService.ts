/**
 * lmStudioService.ts — LM Studio local AI provider
 *
 * LM Studio runs an OpenAI-compatible API server on port 1234.
 * Endpoint: http://localhost:1234/v1 (proxied via /api/lmstudio)
 *
 * Supports: /v1/models, /v1/chat/completions
 * KWD/IFRS: All prompts enforce 3-decimal precision for Kuwaiti Dinar.
 */

const LM_STUDIO_BASE_URL = '/api/lmstudio';

type LMStudioModel = {
  id: string;
  object: string;
};

type LMStudioModelsResponse = {
  data: LMStudioModel[];
};

type LMStudioChatResponse = {
  choices: {
    message: {
      role: string;
      content: string;
    };
    finish_reason: string;
  }[];
};

// ─── JSON Utilities (shared with ollamaService pattern) ──────────────────────

const sanitizeJsonLikeText = (text: string): string =>
  text
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*:)/g, '$1"$2"$3')
    .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, v: string) => `"${v.replace(/"/g, '\\"')}"`)
    .replace(/,\s*([}\]])/g, '$1');

const repairJson = (text: string): string => {
  const stack: string[] = [];
  for (const char of text) {
    if (char === '{') stack.push('}');
    else if (char === '[') stack.push(']');
    else if ((char === '}' || char === ']') && stack.length && stack[stack.length - 1] === char) {
      stack.pop();
    }
  }
  return text + stack.reverse().join('');
};

const extractJson = (text: string): string => {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)?.[1] || trimmed;
  const start = Math.min(
    ...[fenced.indexOf('{'), fenced.indexOf('[')].filter(i => i !== -1),
  );
  if (start === Infinity) return fenced;
  const end = Math.max(fenced.lastIndexOf('}'), fenced.lastIndexOf(']'));
  return repairJson(end > start ? fenced.slice(start, end + 1) : fenced.slice(start));
};

// ─── Core API Functions ───────────────────────────────────────────────────────

export const getLMStudioModels = async (): Promise<LMStudioModel[]> => {
  try {
    const res = await fetch(`${LM_STUDIO_BASE_URL}/v1/models`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: LMStudioModelsResponse = await res.json();
    return data.data || [];
  } catch (err) {
    if (import.meta.env.DEV) console.warn('[LM Studio] Cannot reach /v1/models:', err);
    return [];
  }
};

export const getDefaultLMStudioModel = async (): Promise<string> => {
  const models = await getLMStudioModels();
  return models[0]?.id || 'local-model';
};

export const generateLMStudioText = async (
  prompt: string,
  modelId?: string,
): Promise<string> => {
  const model = modelId || (await getDefaultLMStudioModel());

  const res = await fetch(`${LM_STUDIO_BASE_URL}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content:
            'You are an expert IFRS accountant working with Kuwaiti Dinar (KWD). ' +
            'Always use 3 decimal places for currency values. ' +
            'Return only what is asked — no extra commentary.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.1,
      max_tokens: -1,
      stream: false,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`LM Studio error: ${err || res.statusText}`);
  }

  const data: LMStudioChatResponse = await res.json();
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error('LM Studio returned an empty response.');

  if (import.meta.env.DEV) console.log('[LM Studio] Response:', content);
  return content;
};

export const generateLMStudioJson = async <T>(
  prompt: string,
  modelId?: string,
): Promise<T> => {
  const text = await generateLMStudioText(prompt, modelId);
  const extracted = extractJson(text);
  try {
    return JSON.parse(extracted) as T;
  } catch {
    const sanitized = sanitizeJsonLikeText(extracted);
    try {
      return JSON.parse(sanitized) as T;
    } catch {
      throw new Error(`LM Studio JSON parse failed. Snippet: ${extracted.substring(0, 200)}`);
    }
  }
};
