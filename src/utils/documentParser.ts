export interface ExtractedCandidate {
  sourceSheetName: string;
  rowNumber: number;
  documentNumber: string;
  transactionDate: string;
  description: string;
  direction: 'credit' | 'debit' | 'unknown';
  transactionType: 'Doanh thu' | 'Chi phí' | '';
  paymentMethod: 'Chuyển khoản' | 'Tiền mặt' | '';
  amount: number;
  partnerName: string;
  partnerTaxCode: string;
  overallConfidence: number;
  fieldConfidence: Record<string, number>;
  warnings: string[];
  missingFields: string[];
}

export function checkSupportedFileType(fileName: string): { supported: boolean; error?: string } {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  if (['doc'].includes(ext)) {
    return { supported: false, error: 'Không hỗ trợ định dạng .doc, vui lòng dùng .docx hoặc PDF.' };
  }
  return { supported: true };
}

export async function extractTextFromDocx(buffer: Buffer): Promise<{ text: string }> {
  try {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    return { text: result.value };
  } catch (e: any) {
    throw new Error('Lỗi khi đọc file DOCX: ' + e.message);
  }
}

export function parseExcelTransactions(buffer: Buffer): {
  documentKind: string;
  statementMetadata: any;
  warnings: string[];
  totalCandidateCount: number;
  candidates: ExtractedCandidate[];
  normalizedText: string;
} {
  return {
    documentKind: 'single_document',
    statementMetadata: null,
    warnings: [],
    totalCandidateCount: 0,
    candidates: [],
    normalizedText: ''
  };
}
