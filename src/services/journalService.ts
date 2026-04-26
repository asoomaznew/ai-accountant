import { ExtractedData, JournalEntry } from '../types';
import { CLOVER_BANK_INFO, VENDOR_OFFSET_ACCOUNTS, ACCOUNT_NO_TO_OFFSET_MAPPING, OUTPUT_HEADER } from '../constants';
import * as XLSX from 'xlsx';

function normalizeAccountName(name: string): string {
    return name
        .toUpperCase()
        .replace(/[-_]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function formatDateToDDMMYYYY(isoDate: string): string {
    // Handles dates like '2024-07-29'
    try {
        const date = new Date(isoDate);
        if (isNaN(date.getTime())) return isoDate; // Return original if invalid

        // Use UTC methods to avoid timezone-related date shifts
        const day = String(date.getUTCDate()).padStart(2, '0');
        const month = String(date.getUTCMonth() + 1).padStart(2, '0'); // getUTCMonth is 0-indexed
        const year = date.getUTCFullYear();
        return `${day}-${month}-${year}`;
    } catch (e) {
        return isoDate; // Fallback
    }
}

export function generateJournalEntries(data: ExtractedData): JournalEntry[] {
    const { accountName, accountNumber, transactions } = data;

    if (!transactions || transactions.length === 0) {
        return [];
    }

    // --- Correction Logic ---
    const correctedTransactions = transactions.map(transaction => {
        const lowerCaseDescription = transaction.description.toLowerCase();
        const correctedTransaction = { ...transaction };

        if (lowerCaseDescription.includes("pos purchase")) {
            correctedTransaction.type = 'debit';
        }

        if (lowerCaseDescription.includes("salary credit") || lowerCaseDescription.includes("salary charges")) {
            correctedTransaction.type = 'debit';
        }

        return correctedTransaction;
    });

    // --- Lookups ---
    const normalizedInputName = normalizeAccountName(accountName);
    const bankInfo = CLOVER_BANK_INFO.find(info =>
        info.accountNo === accountNumber ||
        (info.oldAccountNo && info.oldAccountNo === accountNumber) ||
        normalizeAccountName(info.accountName) === normalizedInputName
    );

    const finalJournalAccountNo = bankInfo ? bankInfo.accountNo : accountNumber;

    // Default mapping for offset account
    const defaultOffsetAccount = ACCOUNT_NO_TO_OFFSET_MAPPING[finalJournalAccountNo] || '50-000001';

    if (!bankInfo) {
        console.warn(`Could not find matching bank info for account number: ${accountNumber}. Some fields may be 'N/A'.`);
    }

    // Filter out transactions that should be ignored based on description.
    const filteredTransactions = correctedTransactions.filter(transaction => {
        const lowerCaseDescription = transaction.description.toLowerCase();

        if (transaction.type === 'debit' && lowerCaseDescription.includes("fees")) {
            return false;
        }

        return !lowerCaseDescription.includes("transfer deposit knet")
            && !lowerCaseDescription.includes("merchant rcon pay")
            && !lowerCaseDescription.includes("transfer withdrawal rental fee");
    });

    if (filteredTransactions.length === 0) {
        return [];
    }

    // 1. Map all transactions to a preliminary entry structure. Dates remain in YYYY-MM-DD for processing.
    const mappedEntries = filteredTransactions.map(transaction => {
        const postingDate = transaction.date;
        const isCredit = transaction.type === 'credit';
        const lowerDesc = transaction.description.toLowerCase();

        // Override Offset Account based on specific content in description
        let transactionOffsetAccount = defaultOffsetAccount;
        let transactionOffsetAccountType = 2; // Default

        if (lowerDesc.includes("011010232800") || lowerDesc.includes("al mazaya prime")) {
            transactionOffsetAccount = '50-000001';
        } else if (lowerDesc.includes("saving account profit")) {
            transactionOffsetAccount = 'M52708';
            transactionOffsetAccountType = 0;
        }

        return {
            journalNumber: isCredit ? 2 : 1,
            journalName: isCredit ? 'CRNOTE' : 'STVINV',
            postingDate: postingDate,
            accountType: 6,
            accountNo: finalJournalAccountNo,
            description: transaction.description,
            debitAmount: isCredit ? transaction.amount : '',
            creditAmount: isCredit ? '' : transaction.amount,
            currencyCode: 'KWD',
            exchangeRate: 100,
            offsetAccountType: transactionOffsetAccountType,
            offsetAccount: transactionOffsetAccount,
            documentNo: '',
            documentDate: postingDate,
            dueDate: postingDate,
            assetTransType: '',
            postingProfile: 'Vend Post',
            paymentMode: '',
            paymentReference: '',
            activities: bankInfo?.activities || 'N/A',
            country: bankInfo?.country || 'N/A',
            departments: bankInfo?.departments || 'N/A',
            projectId: bankInfo?.projectId || 'N/A',
            propertyId: bankInfo?.propertyId || 'N/A',
            // Placeholders to be replaced after sorting
            lineNum: 0,
            numberOfVoucher: 0,
            invoiceNo: '',
        };
    });

    // 2. Club bank charges and small debits
    const isAggregatableDebit = (e: any) => {
        const isDebit = e.journalName === 'STVINV' || e.journalName === 'CRNOTE'; // Both journal names can be on the credit side now
        if (!isDebit || e.creditAmount === '') return false;

        const isSmallAmount = typeof e.creditAmount === 'number' && e.creditAmount <= 9;
        const isTfrCharge = e.description.toLowerCase().includes('tfr charge');

        return isSmallAmount || isTfrCharge;
    };

    const debitsToAggregate = mappedEntries.filter(isAggregatableDebit);
    const otherEntries = mappedEntries.filter(e => !isAggregatableDebit(e));

    if (debitsToAggregate.length > 0) {
        const totalAggregatedAmount = debitsToAggregate.reduce((sum, e) => sum + (e.creditAmount as number), 0);
        const latestDate = new Date(Math.max(...debitsToAggregate.map(t => new Date(t.postingDate).getTime())));
        const latestDateString = latestDate.toISOString().split('T')[0]; // Format as YYYY-MM-DD for processing

        const aggregatedDebitEntry = {
            ...debitsToAggregate[0], // Use first as a template
            postingDate: latestDateString,
            documentDate: latestDateString,
            dueDate: latestDateString,
            description: 'Aggregated Bank Charges and Fees',
            debitAmount: '',
            creditAmount: totalAggregatedAmount,
        };
        otherEntries.push(aggregatedDebitEntry);
    }


    // 3. Sort the entries: first by journal name (CRNOTE > STVINV), then by posting date.
    otherEntries.sort((a, b) => {
        if (a.journalName !== b.journalName) {
            if (a.journalName === 'STVINV') return -1;
            if (b.journalName === 'STVINV') return 1;
            return a.journalName.localeCompare(b.journalName);
        }
        return new Date(a.postingDate).getTime() - new Date(b.postingDate).getTime();
    });

    // 4. Finalize the entries by iterating over the sorted list to assign sequential numbers and format dates.
    const finalOfficialAccountName = bankInfo ? bankInfo.accountName : accountName;
    // Shorten account name prefix to 4 chars to save space for Invoice No (Limit 20)
    const shortAccountName = finalOfficialAccountName.split(' ')[0].toUpperCase().substring(0, 4);
    let lineNumCounter = 0;
    let lastJournalNum = -1; // Initialize with a value that won't match any journal number
    const seenInvoices = new Set<string>();

    return otherEntries.map((entry, index) => {
        if (entry.journalNumber !== lastJournalNum) {
            lastJournalNum = entry.journalNumber;
            lineNumCounter = 1;
        } else {
            lineNumCounter++;
        }

        const invoiceCounter = index + 1;
        const date = new Date(entry.postingDate);
        const monthName = date.toLocaleString('en-US', { month: 'short' }).toUpperCase();
        const originalDescLower = entry.description.toLowerCase();

        // Updated Description logic
        let finalDescription = '';
        if (originalDescLower.includes("011010232800") || originalDescLower.includes("al mazaya prime")) {
            finalDescription = `${entry.accountNo}/Transfer from/to Al Mazaya Prime`;
        } else if (originalDescLower.includes("saving account profit")) {
            finalDescription = `${entry.accountNo}/Saving account profit Deposit`;
        } else if (entry.description === 'Aggregated Bank Charges and Fees') {
            finalDescription = entry.description;
        } else {
            const typeSuffix = entry.journalName === 'CRNOTE' ? 'TT' : 'PMT';
            finalDescription = `${entry.accountNo}/INVESTOR-SLARY/${monthName}-26/${typeSuffix}`;
        }

        // Target: "ACC-Sal-MMM-0" - Length check to ensure <= 20 and unique
        let generatedInvoiceNo = `${shortAccountName}-Sal-${monthName}-${invoiceCounter}`;
        if (generatedInvoiceNo.length > 20) {
            // Further truncate if counter is large
            generatedInvoiceNo = `${shortAccountName.substring(0, 3)}-S-${monthName.substring(0, 3)}-${invoiceCounter}`;
        }

        let finalInvoiceNo = generatedInvoiceNo.substring(0, 20);
        let suffix = 1;
        while (seenInvoices.has(finalInvoiceNo)) {
            const base = generatedInvoiceNo.length > 17 ? generatedInvoiceNo.substring(0, 17) : generatedInvoiceNo;
            finalInvoiceNo = `${base}-${suffix}`.substring(0, 20);
            suffix++;
        }
        seenInvoices.add(finalInvoiceNo);

        const finalEntry: JournalEntry = {
            ...entry,
            description: finalDescription,
            lineNum: lineNumCounter,
            numberOfVoucher: lineNumCounter,
            invoiceNo: finalInvoiceNo,
            postingDate: formatDateToDDMMYYYY(entry.postingDate),
            documentDate: formatDateToDDMMYYYY(entry.documentDate),
            dueDate: formatDateToDDMMYYYY(entry.dueDate),
        };
        return finalEntry;
    });
}

export function convertToXLSX(data: JournalEntry[]): ArrayBuffer {
    const header = OUTPUT_HEADER;
    const rows = data.map(entry => [
        entry.journalNumber,
        entry.journalName,
        entry.lineNum,
        entry.postingDate,
        entry.accountType,
        entry.accountNo,
        entry.description,
        entry.debitAmount,
        entry.creditAmount,
        entry.currencyCode,
        entry.exchangeRate,
        entry.offsetAccountType,
        entry.offsetAccount,
        entry.invoiceNo,
        entry.documentNo,
        entry.documentDate,
        entry.dueDate,
        entry.assetTransType,
        entry.postingProfile,
        entry.paymentMode,
        entry.paymentReference,
        entry.numberOfVoucher,
        entry.activities,
        entry.country,
        entry.departments,
        entry.projectId,
        entry.propertyId
    ]);

    const worksheetData = [header, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(worksheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "JournalEntries");
    return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}