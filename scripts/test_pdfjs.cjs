const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');

async function extractText(pdfPath) {
    const loadingTask = pdfjs.getDocument(pdfPath);
    const pdf = await loadingTask.promise;
    let fullText = "";
    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map((item) => item.str).join(" ");
        fullText += pageText + "\n";
    }
    console.log(fullText.substring(0, 3000));
}

extractText('./04/FOURTH-MEDICAL-CENTER-011010232770-01-04-2026-15-04-2026.pdf').catch(console.error);
