const fs = require('fs');

const normalizeWhitespace = (value) => value.replace(/\s+/g, ' ').trim();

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

const text = fs.readFileSync('pdf_text.txt', 'utf-8');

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

console.log(`Found ${transactions.length} transactions`);
console.log(transactions.slice(0, 3));
console.log("...");
console.log(transactions.slice(-2));
