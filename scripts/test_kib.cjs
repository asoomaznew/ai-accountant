const fs = require('fs');
const pdfParse = require('pdf-parse');

async function extractText(pdfPath) {
    const dataBuffer = fs.readFileSync(pdfPath);
    const data = await pdfParse(dataBuffer);
    console.log(data.text.substring(0, 3000));
}

extractText('./04/FOURTH-MEDICAL-CENTER-011010232770-01-04-2026-15-04-2026.pdf').catch(console.error);
