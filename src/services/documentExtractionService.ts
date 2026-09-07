import { ExtractedTransaction } from '../types';
import { auth } from '../lib/firebase';

export interface DocumentUploadPayload {
  fileName: string;
  fileMimeType: string;
  base64Data?: string;
  textContent?: string;
  fileSize: number;
}

export const documentExtractionService = {
  /**
   * Real authenticated extraction service via Gemini AI backend.
   * Requires valid Firebase authentication before sending request.
   */
  extractRealDocument: async (payload: DocumentUploadPayload): Promise<ExtractedTransaction> => {
    if (!auth.currentUser) {
      const err = new Error('Vui lòng đăng nhập để xử lý chứng từ thật.');
      (err as any).status = 401;
      throw err;
    }

    let token: string;
    try {
      token = await auth.currentUser.getIdToken(true);
      if (!token) {
        throw new Error('Token is empty');
      }
    } catch {
      try {
        if (typeof auth.signOut === 'function') {
          await auth.signOut();
        }
      } catch {
        // ignore sign-out error
      }
      const err = new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      (err as any).status = 401;
      throw err;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    const res = await fetch('/api/extract-document', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      const err = new Error(data.error || 'Có lỗi xảy ra khi xử lý chứng từ qua Gemini AI.');
      (err as any).status = res.status;
      throw err;
    }

    const item = data.data;
    return {
      documentKind: item.documentKind,
      statementMetadata: item.statementMetadata,
      transactionDate: {
        value: item.transactionDate,
        confidence: item.fieldConfidence?.transactionDate ?? 0,
      },
      documentNumber: {
        value: item.documentNumber,
        confidence: item.fieldConfidence?.documentNumber ?? 0,
      },
      description: {
        value: item.description,
        confidence: item.fieldConfidence?.description ?? 0,
      },
      direction: item.direction
        ? {
            value: item.direction,
            confidence: 90,
          }
        : undefined,
      transactionType: {
        value: item.transactionType as '' | 'Doanh thu' | 'Chi phí',
        confidence: item.fieldConfidence?.transactionType ?? 0,
      },
      paymentMethod: {
        value: item.paymentMethod as '' | 'Chuyển khoản' | 'Tiền mặt',
        confidence: item.fieldConfidence?.paymentMethod ?? 0,
      },
      amount: {
        value: item.amount,
        confidence: item.fieldConfidence?.amount ?? 0,
      },
      partnerName: {
        value: item.partnerName,
        confidence: item.fieldConfidence?.partnerName ?? 0,
      },
      partnerTaxCode: {
        value: item.partnerTaxCode,
        confidence: item.fieldConfidence?.partnerTaxCode ?? 0,
      },
      overallConfidence: item.overallConfidence,
      warnings: item.warnings || [],
      missingFields: item.missingFields || [],
      fieldConfidence: item.fieldConfidence,
      sourceSheetName: item.sourceSheetName,
      rowNumber: item.rowNumber,
      candidates: item.candidates || [],
    };
  },
};
