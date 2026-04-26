const xlsx = require('xlsx');

function loadData(file) {
    const workbook = xlsx.readFile(file);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    return xlsx.utils.sheet_to_json(sheet);
}

const appData = loadData('app.xlsx');
const aiData = loadData('google ai.xlsx');

const appIds = appData.map(r => JSON.stringify({ d: r['Posting Date'], amt: r['Debit Amount'] || r['Credit Amount'], acc: r['Account No'] }));
const aiIds = aiData.map(r => JSON.stringify({ d: r['Posting Date'], amt: r['Debit Amount'] || r['Credit Amount'], acc: r['Account No'] }));

console.log("Rows in Google AI but not in App:");
aiData.forEach(r => {
    const id = JSON.stringify({ d: r['Posting Date'], amt: r['Debit Amount'] || r['Credit Amount'], acc: r['Account No'] });
    if (!appIds.includes(id)) {
        console.log(r);
    }
});

console.log("\nRows in App but not in Google AI:");
appData.forEach(r => {
    const id = JSON.stringify({ d: r['Posting Date'], amt: r['Debit Amount'] || r['Credit Amount'], acc: r['Account No'] });
    if (!aiIds.includes(id)) {
        console.log(r);
    }
});

