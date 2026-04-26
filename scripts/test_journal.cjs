const xlsx = require('xlsx');

function checkAccounts(file) {
    const workbook = xlsx.readFile(file);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const data = xlsx.utils.sheet_to_json(sheet);
    console.log(`\nFile: ${file}`);
    console.log(`Total rows: ${data.length}`);
    const accounts = [...new Set(data.map(r => r['Account No']))];
    accounts.forEach(acc => {
        const rows = data.filter(r => r['Account No'] === acc);
        console.log(`- ${acc}: ${rows.length} rows`);
    });
}

checkAccounts('app.xlsx');
checkAccounts('google ai.xlsx');
