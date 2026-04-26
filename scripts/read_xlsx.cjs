const xlsx = require('xlsx');
const workbook = xlsx.readFile('Consolidated_Journal_Entries-4.xlsx');
const sheet = workbook.Sheets[workbook.SheetNames[0]];
const data = xlsx.utils.sheet_to_json(sheet);
console.log("Total rows:", data.length);
console.log(JSON.stringify(data.slice(0, 5), null, 2));
