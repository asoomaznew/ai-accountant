import fs from 'fs';
import path from 'path';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

const normalizeWhitespace = (value) => value.replace(/\s+/g, ' ').trim();

const extractValueAfterLabel = (text, labels) => {
    const escapedLabels = labels.map(label => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const nextLinePattern = new RegExp(`(?:^|\\n)\\s*(?:${escapedLabels.join('|')})\\s*\\n\\s*([^\\n]+)`, 'i');
    const nextLineMatch = text.match(nextLinePattern);
    if (nextLineMatch?.[1]) return normalizeWhitespace(nextLineMatch[1]);
    const sameLinePattern = new RegExp(`(?:^|\\n)\\s*(?:${escapedLabels.join('|')})\\s*[:\\-]?\\s*([^\\n\\r]+)`, 'i');
    const sameLineMatch = text.match(sameLinePattern);
    if (sameLineMatch?.[1]) return normalizeWhitespace(sameLineMatch[1]);
    return null;
};

const extractAccountNumberFromStatement = (text) => {
    const fromLabel = extractValueAfterLabel(text, ['Account Number']);
    if (fromLabel) {
        const digits = fromLabel.match(/\d{8,}/)?.[0];
        if (digits) return digits;
    }
    const nearLabel = text.match(/Account\s+Number[\s\S]{0,120}?(\d{8,})/i);
    if (nearLabel?.[1]) return nearLabel[1];
    return null;
};

const formatStatementDate = (dateText) => {
    const cleaned = dateText.replace(/\s+/g, '');
    const match = cleaned.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!match) return cleaned;
    const [, day, month, year] = match;
    return `${year}-${month}-${day}`;
};

const inferTransactionType = (description) => {
    const lower = description.toLowerCase();
    const debitKeywords = ['withdrawal', 'debit', 'charge', 'charges', 'fee', 'payment', 'local telex transfer'];
    return debitKeywords.some(kw => lower.includes(kw)) ? 'debit' : 'credit';
};

const extractTransactionsFromStatementText = (text, accountNameHint) => {
    const accountNumber = extractAccountNumberFromStatement(text);
    if (!accountNumber) return null;

    const normalized = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ');
    const blockPattern = /(\d{2}\s*-\s*\d{2}\s*-\s*\d{4})([\s\S]+?)(?=\d{2}\s*-\s*\d{2}\s*-\s*\d{4}|Current Account statement|Total Balance|$)/g;
    const transactions = [];

    for (const match of normalized.matchAll(blockPattern)) {
        const [, rawDate, rawBlock] = match;
        const cleanBlock = rawBlock.replace(/\n(?![0-9])/g, ' ').trim();
        const separatedNumbersBlock = cleanBlock.replace(/(\d+(?:,\d{3})*\.\d{3})(?=\d)/g, '$1 ');
        const numbers = [...separatedNumbersBlock.matchAll(/\d+(?:,\d{3})*\.\d{3}/g)].map(item => item[0]);
        if (numbers.length === 0) continue;
        const amountText = numbers.length >= 2 ? numbers[numbers.length - 2] : numbers[0];
        const amount = Number(amountText.replace(/,/g, ''));
        if (!Number.isFinite(amount) || amount === 0) continue;
        const amountIndex = separatedNumbersBlock.lastIndexOf(amountText);
        const description = normalizeWhitespace((amountIndex >= 0 ? separatedNumbersBlock.slice(0, amountIndex) : separatedNumbersBlock));
        if (!description || description.length < 2) continue;
        transactions.push({ date: formatStatementDate(rawDate), description, amount, type: inferTransactionType(description) });
    }

    return { accountNumber, transactions };
};

async function extractText(pdfPath) {
    const dataBuffer = new Uint8Array(fs.readFileSync(pdfPath));
    const loadingTask = pdfjsLib.getDocument({ data: dataBuffer });
    const pdf = await loadingTask.promise;
    let fullText = "";
    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map((item) => item.str).join(" ");
        fullText += pageText + "\n";
    }
    return fullText;
}

async function run() {
    const text = await extractText('./04/YARROW-POLYCLINIC-011010234765-16-04-2026-25-04-2026.pdf');
    const parsed = extractTransactionsFromStatementText(text);
    console.log("AccountNumber:", parsed?.accountNumber);
    console.log("Transactions:", parsed?.transactions.length);
}
run().catch(console.error);
