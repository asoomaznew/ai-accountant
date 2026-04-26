const xlsx = require('xlsx');

function printData(file, name) {
    console.log(`\n--- ${name} ---`);
    try {
        const workbook = xlsx.readFile(file);
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(sheet);
        console.log(`Total rows: ${data.length}`);
        if (data.length > 0) {
            console.log(JSON.stringify(data.slice(0, 3), null, 2));
            console.log("...");
            console.log(JSON.stringify(data.slice(-2), null, 2));
        }
    } catch(e) {
        console.log("Error reading", name, e.message);
    }
}

printData('app.xlsx', 'App Output');
printData('google ai.xlsx', 'Google AI Output');
