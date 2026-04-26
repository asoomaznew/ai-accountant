import * as XLSX from 'xlsx';

export const extractTextFromExcel = async (file: File): Promise<string> => {
    const fileReader = new FileReader();

    return new Promise((resolve, reject) => {
        fileReader.onload = async (event) => {
            if (!event.target?.result) {
                return reject(new Error("Failed to read file."));
            }

            try {
                const data = new Uint8Array(event.target.result as ArrayBuffer);
                const workbook = XLSX.read(data, { type: 'array' });
                let fullText = "";

                workbook.SheetNames.forEach((sheetName: string) => {
                    const sheet = workbook.Sheets[sheetName];
                    const sheetText = XLSX.utils.sheet_to_csv(sheet);
                    fullText += sheetText + "\n";
                });
                
                resolve(fullText);
            } catch (error) {
                if (error instanceof Error) {
                    reject(new Error(`Excel processing error: ${error.message}`));
                } else {
                    reject(new Error("An unknown error occurred during Excel processing."));
                }
            }
        };

        fileReader.onerror = () => {
            reject(new Error("Error reading file."));
        };

        fileReader.readAsArrayBuffer(file);
    });
};