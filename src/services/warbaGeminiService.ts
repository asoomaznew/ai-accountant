import { ExtractedData } from '../types';
import { extractTransactionsFromOllama } from './ollamaService';

export async function extractTransactionsFromText(text: string): Promise<ExtractedData> {
  return extractTransactionsFromOllama(text, 'Warba Medical Polyclinic');
}
