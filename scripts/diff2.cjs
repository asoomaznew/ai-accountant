const xlsx = require('xlsx');

function loadData(file) {
    const workbook = xlsx.readFile(file);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    return xlsx.utils.sheet_to_json(sheet);
}

const appData = loadData('app.xlsx');
console.log("Unique accounts in app.xlsx:");
console.log([...new Set(appData.map(r => r['Account No']))]);

const aiData = loadData('google ai.xlsx');
console.log("Unique accounts in google ai.xlsx:");
console.log([...new Set(aiData.map(r => r['Account No']))]);
