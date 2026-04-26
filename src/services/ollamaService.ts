import type { ExtractedData } from '../types';

// Production-Level Configuration: Use env variables or sensible defaults
const DEFAULT_URL = 'http://localhost:11434';
const OLLAMA_BASE_URL = import.meta.env.VITE_OLLAMA_BASE_URL || '/api/ollama';

type OllamaGenerateResponse = {
    response?: string;
};

const normalizeWhitespace = (value: string): string => value.replace(/\s+/g, ' ').trim();

const STATEMENT_FIELD_BOUNDARIES = [
    'Account Number', 'Account Type', 'Account Title', 'Corporate Name', 'Name',
    'IBAN', 'address', 'Phone', 'City', 'Zip', 'State', 'Branch',
    'Begining Balance', 'Beginning Balance', 'End Balance',
    'DateDescriptionDebitCreditBalance', 'Current Account statement', 'Total Balance',
];

/**
 * Robustly extracts a value after a set of labels, handling multi-line layouts
 */
const extractValueAfterLabel = (text: string, labels: string[]): string | null => {
    const escapedLabels = labels.map(label => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

    // Try multi-line match first
    const nextLinePattern = new RegExp(`(?:^|\\n)\\s*(?:${escapedLabels.join('|')})\\s*\\n\\s*([^\\n]+)`, 'i');
    const nextLineMatch = text.match(nextLinePattern);
    if (nextLineMatch?.[1]) return normalizeWhitespace(nextLineMatch[1]);

    // Try same-line match
    const sameLinePattern = new RegExp(`(?:^|\\n)\\s*(?:${escapedLabels.join('|')})\\s*[:\\-]?\\s*([^\\n\\r]+)`, 'i');
    const sameLineMatch = text.match(sameLinePattern);
    if (sameLineMatch?.[1]) return normalizeWhitespace(sameLineMatch[1]);

    return null;
};

const extractAccountNumberFromStatement = (text: string): string | null => {
    const fromLabel = extractValueAfterLabel(text, ['Account Number']);
    if (fromLabel) {
        const digits = fromLabel.match(/\d{8,}/)?.[0];
        if (digits) return digits;
    }

    const nearLabel = text.match(/Account\s+Number[\s\S]{0,120}?(\d{8,})/i);
    if (nearLabel?.[1]) return nearLabel[1];

    const flattened = normalizeWhitespace(text);
    const ibanMatch = flattened.match(/KW\d{2}KWIB\d{14}(\d{12})/i);
    if (ibanMatch?.[1]) return ibanMatch[1];

    const genericOldAccount = flattened.match(/\b0\d{11}\b/);
    if (genericOldAccount?.[0]) return genericOldAccount[0];

    return text.match(/Account\s+Number\s*:?\s*(\d{8,})/i)?.[1] || null;
};

const extractAccountNameFromStatement = (text: string): string | null => {
    const fromLabel = extractValueAfterLabel(text, ['Account Title', 'Corporate Name', 'Name']);
    if (fromLabel) return fromLabel;

    const flattened = normalizeWhitespace(text);
    for (const label of ['Account Title', 'Corporate Name', 'Name']) {
        const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const boundaries = STATEMENT_FIELD_BOUNDARIES
            .filter(boundary => boundary !== label)
            .map(boundary => boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const pattern = new RegExp(`${escapedLabel}\s+(.+?)(?=\s+(?:${boundaries.join('|')})\b|$)`, 'i');
        const match = flattened.match(pattern);
        if (match?.[1]) return normalizeWhitespace(match[1]);
    }
    return null;
};

const hasNoTransactions = (text: string): boolean => {
    const lower = text.toLowerCase();
    return lower.includes('no transaction found') || 
           lower.includes("you don’t have any transaction") || 
           lower.includes("you don't have any transaction");
};

const formatStatementDate = (dateText: string): string => {
    const cleaned = dateText.replace(/\s+/g, '');
    const match = cleaned.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!match) return cleaned;
    const [, day, month, year] = match;
    return `${year}-${month}-${day}`;
};

const inferTransactionType = (description: string): 'credit' | 'debit' => {
    const lower = description.toLowerCase();
    const debitKeywords = ['withdrawal', 'debit', 'charge', 'charges', 'fee', 'payment', 'local telex transfer'];
    return debitKeywords.some(kw => lower.includes(kw)) ? 'debit' : 'credit';
};

/**
 * Deterministic extraction logic - Essential for KIB Statements (KD/3 decimals)
 */
const extractTransactionsFromStatementText = (text: string, accountNameHint?: string): ExtractedData | null => {
    const accountNumber = extractAccountNumberFromStatement(text);
    const accountName = accountNameHint || extractAccountNameFromStatement(text) || 'UNKNOWN ACCOUNT';

    if (!accountNumber) return null;

    const normalized = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ');
    const blockPattern = /(\d{2}\s*-\s*\d{2}\s*-\s*\d{4})([\s\S]+?)(?=\d{2}\s*-\s*\d{2}\s*-\s*\d{4}|Current Account statement|Total Balance|$)/g;
    const transactions: ExtractedData['transactions'] = [];

    for (const match of normalized.matchAll(blockPattern)) {
        const [, rawDate, rawBlock] = match;
        const cleanBlock = rawBlock.replace(/\n(?![0-9])/g, ' ').trim();
        
        // Handle concatenated numbers common in KIB PDF parsing (e.g. 10.00051.347)
        // Important for Kuwaiti Dinar (KD) which uses 3 decimal places
        const separatedNumbersBlock = cleanBlock.replace(/(\d+(?:,\d{3})*\.\d{3})(?=\d)/g, '$1 ');
        const numbers = [...separatedNumbersBlock.matchAll(/\d+(?:,\d{3})*\.\d{3}/g)].map(item => item[0]);
        
        if (numbers.length === 0) continue;

        // The amount is typically the second-to-last or last number in KIB statements
        const amountText = numbers.length >= 2 ? numbers[numbers.length - 2] : numbers[0];
        const amount = Number(amountText.replace(/,/g, ''));
        
        if (!Number.isFinite(amount) || amount === 0) continue;

        const amountIndex = separatedNumbersBlock.lastIndexOf(amountText);
        const description = normalizeWhitespace(
            (amountIndex >= 0 ? separatedNumbersBlock.slice(0, amountIndex) : separatedNumbersBlock)
        );

        if (!description || description.length < 2) continue;

        transactions.push({
            date: formatStatementDate(rawDate),
            description,
            amount,
            type: inferTransactionType(description),
        });
    }

    return { accountName, accountNumber, transactions };
};

/**
 * AI Output Recovery: Fixes common LLM formatting issues
 */
const sanitizeJsonLikeText = (text: string): string => {
    return text
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*:)/g, '$1"$2"$3')
        .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, value: string) => `"${value.replace(/"/g, '\\"')}"`)
        .replace(/,\s*([}\]])/g, '$1');
};

const repairJson = (text: string): string => {
    let balanced = text;
    const stack: string[] = [];
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (char === '{') stack.push('}');
        else if (char === '[') stack.push(']');
        else if (char === '}' || char === ']') {
            if (stack.length > 0 && stack[stack.length - 1] === char) stack.pop();
        }
    }
    while (stack.length > 0) balanced += stack.pop();
    return balanced;
};

const extractJson = (text: string): string => {
    const trimmed = text.trim();
    const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    const targetText = fencedMatch?.[1] || trimmed;

    const firstBrace = targetText.indexOf('{');
    const firstBracket = targetText.indexOf('[');
    const startIdx = (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) ? firstBrace : firstBracket;

    if (startIdx === -1) return targetText;

    const lastBrace = targetText.lastIndexOf('}');
    const lastBracket = targetText.lastIndexOf(']');
    const endIdx = Math.max(lastBrace, lastBracket);

    if (endIdx !== -1 && endIdx > startIdx) {
        return repairJson(targetText.slice(startIdx, endIdx + 1));
    }

    return repairJson(targetText.slice(startIdx));
};

export const getDefaultOllamaModel = async (): Promise<string> => {
    try {
        const response = await fetch(`${OLLAMA_BASE_URL.startsWith('/') ? '' : OLLAMA_BASE_URL}/api/tags`);
        if (!response.ok) throw new Error();
        const data = await response.json();
        return data?.models?.[0]?.name || 'llama3.1';
    } catch {
        // Fallback for development/offline
        return 'llama3.1';
    }
};

export const generateOllamaText = async (prompt: string, modelName?: string): Promise<string> => {
    const model = modelName || await getDefaultOllamaModel();
    const url = OLLAMA_BASE_URL.startsWith('/') ? OLLAMA_BASE_URL : `${OLLAMA_BASE_URL}/api/generate`;

    if (import.meta.env.DEV) {
        console.log(`[Ollama] Requesting ${model} at ${url}`);
    }

    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model,
            prompt,
            stream: false,
            options: { temperature: 0.1, num_predict: -1, num_ctx: 131072 },
        }),
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Ollama request failed: ${errorText || response.statusText}`);
    }

    const data: OllamaGenerateResponse = await response.json();
    const result = data.response?.trim();
    if (!result) throw new Error('Ollama returned an empty response.');
    
    if (import.meta.env.DEV) {
        console.log(`[Ollama] Raw Response:`, result);
    }
    
    return result;
};

export const generateOllamaJson = async <T>(prompt: string, modelName?: string): Promise<T> => {
    const text = await generateOllamaText(prompt, modelName);
    const extracted = extractJson(text);

    try {
        return JSON.parse(extracted) as T;
    } catch (strictError) {
        const sanitized = sanitizeJsonLikeText(extracted);
        try {
            return JSON.parse(sanitized) as T;
        } catch (sanitizedError) {
            console.error('[Ollama] JSON Parse Failure. Raw:', extracted);
            throw new Error(`Failed to parse AI JSON. Raw snippet: ${extracted.substring(0, 200)}`);
        }
    }
};

/**
 * Accounting specific: Filename generation for bank statements
 */
export const getMedicalStatementFilenameFromOllama = async (text: string): Promise<string | null> => {
    const prompt = `From the medical statement text below, extract:
{ "name": "Patient/Clinic", "accountNumber": "Full No", "toDate": "DD-MMM" }
Return ONLY valid JSON.
Text: ${text.substring(0, 5000)}`;

    const parsed = await generateOllamaJson<{ name?: string; accountNumber?: string; toDate?: string }>(prompt);
    if (!parsed.name || !parsed.accountNumber || !parsed.toDate) return null;
    return `${parsed.name}-${parsed.accountNumber.slice(-4)}-${parsed.toDate}`;
};

/**
 * Main Extraction Entry Point: Hybrid (Deterministic + AI)
 */
export const extractTransactionsFromOllama = async (
    text: string,
    accountNameHint?: string
): Promise<ExtractedData> => {
    const fallbackAccountNumber = extractAccountNumberFromStatement(text);
    const fallbackAccountName = accountNameHint || extractAccountNameFromStatement(text) || 'UNKNOWN';
    
    // Step 1: Try deterministic parsing (Faster & More accurate for known KIB formats)
    const deterministicParsed = extractTransactionsFromStatementText(text, accountNameHint);
    
    if (hasNoTransactions(text)) {
        return {
            accountName: fallbackAccountName,
            accountNumber: fallbackAccountNumber || 'UNKNOWN',
            transactions: [],
        };
    }

    if (deterministicParsed && deterministicParsed.transactions.length > 0) {
        return deterministicParsed;
    }

    // Step 2: AI Fallback for complex/unknown formats
    const prompt = `Analyze this bank statement and return ONLY valid JSON:
{
  "accountName": "Name",
  "accountNumber": "Number",
  "transactions": [
    { "date": "YYYY-MM-DD", "description": "Text", "amount": 1.23, "type": "credit|debit" }
  ]
}
Rules: CREDIT=Deposit, DEBIT=Withdrawal/Fee. Use 3 decimal places for KD.
Text: ${text}`;

    try {
        const parsed = await generateOllamaJson<ExtractedData>(prompt);
        return {
            accountName: parsed?.accountName || fallbackAccountName,
            accountNumber: parsed?.accountNumber || fallbackAccountNumber || 'UNKNOWN',
            transactions: (parsed?.transactions || []).map(t => ({
                ...t,
                amount: Math.abs(Number(t.amount)),
                type: t.type === 'credit' ? 'credit' : 'debit'
            }))
        };
    } catch (error) {
        // Ultimate fallback
        if (deterministicParsed) return deterministicParsed;
        throw error;
    }
};