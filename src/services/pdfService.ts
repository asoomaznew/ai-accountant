
import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://esm.sh/pdfjs-dist@4.5.136/build/pdf.worker.mjs`;

export const extractTextFromPdf = async (file: File): Promise<string> => {
  const pages = await extractTextFromPdfWithPageNumbers(file);
  return pages.map(p => p.text).join("\n");
};

export interface PageText {
  pageNum: number;
  text: string;
}

export const extractTextFromPdfWithPageNumbers = async (file: File): Promise<PageText[]> => {
  const fileReader = new FileReader();

  return new Promise((resolve, reject) => {
    fileReader.onload = async (event) => {
      if (!event.target?.result) {
        return reject(new Error("Failed to read file."));
      }

      try {
        const typedarray = new Uint8Array(event.target.result as ArrayBuffer);
        const pdf = await pdfjsLib.getDocument(typedarray).promise;
        
        // Sequential page processing to prevent worker crashes
        const pagesText = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map((item: any) => 'str' in item ? item.str : '').join(" ");
          pagesText.push({ pageNum: i, text: pageText });
        }
        
        await pdf.destroy();
        resolve(pagesText);
      } catch (error) {
        if (error instanceof Error) {
            reject(new Error(`PDF processing error: ${error.message}`));
        } else {
            reject(new Error("An unknown error occurred during PDF processing."));
        }
      }
    };

    fileReader.onerror = () => {
      reject(new Error("Error reading file."));
    };
    
    fileReader.readAsArrayBuffer(file);
  });
};

export interface KeywordSearchResult {
  [keyword: string]: number[]; // page numbers are 1-based
}

export const searchKeywordsInPdf = async (file: File, keywords: string[]): Promise<KeywordSearchResult> => {
  const fileReader = new FileReader();

  return new Promise((resolve, reject) => {
    fileReader.onload = async (event) => {
      if (!event.target?.result) {
        return reject(new Error("Failed to read file."));
      }

      try {
        const typedarray = new Uint8Array(event.target.result as ArrayBuffer);
        const pdf = await pdfjsLib.getDocument(typedarray).promise;
        
        const results: KeywordSearchResult = {};
        keywords.forEach(kw => results[kw] = []);

        const lowerCaseKeywords = keywords.map(k => k.toLowerCase());

        // Process pages sequentially
        const pages = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            const pageText = textContent.items.map((item: any) => 'str' in item ? item.str : '').join(" ");
            const pageTextLower = pageText.toLowerCase();
            pages.push({ pageNum: i, textLower: pageTextLower });
        }
        
        await pdf.destroy();

        pages.forEach(({ pageNum, textLower }) => {
            lowerCaseKeywords.forEach((keyword, index) => {
                if (textLower.includes(keyword)) {
                    results[keywords[index]].push(pageNum);
                }
            });
        });

        resolve(results);
      } catch (error) {
        if (error instanceof Error) {
            reject(new Error(`PDF processing error: ${error.message}`));
        } else {
            reject(new Error("An unknown error occurred during PDF processing."));
        }
      }
    };

    fileReader.onerror = () => {
      reject(new Error("Error reading file."));
    };
    
    fileReader.readAsArrayBuffer(file);
  });
};
