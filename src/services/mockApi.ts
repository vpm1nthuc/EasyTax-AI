import {
  SourceDocument,
  ExtractedTransaction,
} from '../types';
import { auth } from '../lib/firebase';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const mockApi = {
  /**
   * Sample document extraction (Dùng chứng từ mẫu)
   * This is explicitly labelled demo data and runs locally without calling Gemini AI.
   */
  extractDocument: async (_document?: SourceDocument): Promise<ExtractedTransaction> => {
    await delay(600); // simulate processing
    return {
      transactionDate: { value: '2026-08-15', confidence: 98 },
      documentNumber: { value: 'HD001254', confidence: 95 },
      description: { value: 'Bán 20 set chè dưỡng nhan', confidence: 92 },
      transactionType: { value: 'Doanh thu', confidence: 99 },
      paymentMethod: { value: 'Chuyển khoản', confidence: 97 },
      amount: { value: 5600000, confidence: 99 },
      partnerName: { value: 'Công ty TNHH Dịch vụ và Thương mại ABCD', confidence: 96 },
      partnerTaxCode: { value: '0312345678', confidence: 45 }, // intentionally low for review demo
      overallConfidence: 94,
      warnings: ['Mã số thuế đối tác có độ rõ nét thấp (45%), vui lòng đối chiếu lại.'],
      missingFields: [],
      fieldConfidence: {
        transactionDate: 98,
        documentNumber: 95,
        description: 92,
        transactionType: 99,
        paymentMethod: 97,
        amount: 99,
        partnerName: 96,
        partnerTaxCode: 45,
      },
      sourceSheetName: 'Sheet1',
      rowNumber: 1,
      candidates: [
        {
          sourceSheetName: 'Sheet1',
          rowNumber: 1,
          documentNumber: 'HD001254',
          transactionDate: '2026-08-15',
          description: 'Bán 20 set chè dưỡng nhan',
          transactionType: 'Doanh thu',
          paymentMethod: 'Chuyển khoản',
          amount: 5600000,
          partnerName: 'Công ty TNHH Dịch vụ và Thương mại ABCD',
          partnerTaxCode: '0312345678',
          overallConfidence: 94,
        },
      ],
    };
  },

  /**
   * Sample bank statement extraction (Dùng sao kê ngân hàng mẫu)
   * Multi-row demo with credit and debit transactions for testing table view and batch actions.
   */
  extractBankStatementDemo: async (): Promise<ExtractedTransaction> => {
    await delay(600);
    return {
      documentKind: 'bank_statement',
      statementMetadata: {
        bankName: 'Vietcombank',
        accountNumber: '1029384756',
        statementPeriod: 'Tháng 08/2026',
      },
      transactionDate: { value: '2026-08-05', confidence: 95 },
      documentNumber: { value: 'FT2621700192', confidence: 94 },
      description: { value: 'CT tu 0011002345678 - NGUYEN VAN A thanh toan don hang', confidence: 90 },
      direction: { value: 'credit', confidence: 99 },
      transactionType: { value: 'Doanh thu', confidence: 85 },
      paymentMethod: { value: 'Chuyển khoản', confidence: 98 },
      amount: { value: 3500000, confidence: 98 },
      partnerName: { value: 'NGUYEN VAN A', confidence: 88 },
      partnerTaxCode: { value: '', confidence: 0 },
      overallConfidence: 93,
      warnings: ['Vui lòng kiểm tra và phân loại doanh thu/chi phí cho các giao dịch trong sao kê trước khi ghi sổ.'],
      missingFields: [],
      fieldConfidence: {
        transactionDate: 95,
        documentNumber: 94,
        description: 90,
        transactionType: 85,
        paymentMethod: 98,
        amount: 98,
        partnerName: 88,
        partnerTaxCode: 0,
      },
      candidates: [
        {
          sourceSheetName: 'SaoKe',
          rowNumber: 1,
          documentNumber: 'FT2621700192',
          transactionDate: '2026-08-05',
          description: 'CT tu 0011002345678 - NGUYEN VAN A thanh toan don hang',
          direction: 'credit',
          transactionType: 'Doanh thu',
          paymentMethod: 'Chuyển khoản',
          amount: 3500000,
          partnerName: 'NGUYEN VAN A',
          overallConfidence: 93,
        },
        {
          sourceSheetName: 'SaoKe',
          rowNumber: 2,
          documentNumber: 'FT2621700288',
          transactionDate: '2026-08-07',
          description: 'MBVCB.629384.Chi phi mua nguyen lieu va vat tu dong goi',
          direction: 'debit',
          transactionType: 'Chi phí',
          paymentMethod: 'Chuyển khoản',
          amount: 1250000,
          partnerName: 'Cty TNHH Bao Bi Xanh',
          overallConfidence: 92,
        },
        {
          sourceSheetName: 'SaoKe',
          rowNumber: 3,
          documentNumber: 'FT2621700341',
          transactionDate: '2026-08-12',
          description: 'Chuyen tien thanh toan tien dien thang 07',
          direction: 'debit',
          transactionType: 'Chi phí',
          paymentMethod: 'Chuyển khoản',
          amount: 850000,
          partnerName: 'EVN HCMC',
          overallConfidence: 90,
        },
        {
          sourceSheetName: 'SaoKe',
          rowNumber: 4,
          documentNumber: 'FT2621700410',
          transactionDate: '2026-08-18',
          description: 'Khach chuyen tien mua set qua tang trung thu',
          direction: 'credit',
          transactionType: 'Doanh thu',
          paymentMethod: 'Chuyển khoản',
          amount: 4800000,
          partnerName: 'TRAN THI B',
          overallConfidence: 94,
        },
      ],
    };
  },

  /**
   * Real authenticated extraction service via Gemini AI backend.
   * Requires valid Firebase authentication before sending request.
   */
  extractRealDocument: async (payload: {
    fileName: string;
    fileMimeType: string;
    base64Data?: string;
    textContent?: string;
    fileSize: number;
  }): Promise<ExtractedTransaction> => {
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
      'Authorization': `Bearer ${token}`,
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
