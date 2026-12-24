// Bản đóng băng của logic trích xuất trước khi cải tiến. Chỉ dùng để so sánh, không sửa.

import { Type } from '@google/genai';
import { ExtractedCandidate } from '../../src/types';
import { parseBankDate } from '../../src/utils/validation';

// Deterministic Currency parser
export function parseDeterministicAmount(rawAmount: any): number {
  if (typeof rawAmount === 'number' && !isNaN(rawAmount)) {
    return Math.max(0, Math.round(rawAmount));
  }
  if (typeof rawAmount === 'string') {
    const cleanStr = rawAmount.replace(/[^\d.,]/g, '').trim();
    if (!cleanStr) return 0;

    // Both separators present (e.g. 5,600,000.50 or 5.600.000,50)
    if (cleanStr.includes('.') && cleanStr.includes(',')) {
      const lastDot = cleanStr.lastIndexOf('.');
      const lastComma = cleanStr.lastIndexOf(',');
      if (lastComma > lastDot) {
        const normalized = cleanStr.replace(/\./g, '').replace(',', '.');
        const parsed = parseFloat(normalized);
        return isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed));
      } else {
        const normalized = cleanStr.replace(/,/g, '');
        const parsed = parseFloat(normalized);
        return isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed));
      }
    }

    // Only dots
    if (cleanStr.includes('.')) {
      const parts = cleanStr.split('.');
      if (parts.length > 1 && parts.every((p, idx) => idx === 0 || p.length === 3)) {
        return parseInt(cleanStr.replace(/\./g, ''), 10) || 0;
      }
      const parsed = parseFloat(cleanStr);
      return isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed));
    }

    // Only commas
    if (cleanStr.includes(',')) {
      const parts = cleanStr.split(',');
      if (parts.length > 1 && parts.every((p, idx) => idx === 0 || p.length === 3)) {
        return parseInt(cleanStr.replace(/,/g, ''), 10) || 0;
      }
      const normalized = cleanStr.replace(',', '.');
      const parsed = parseFloat(normalized);
      return isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed));
    }

    const parsed = parseInt(cleanStr, 10);
    return isNaN(parsed) ? 0 : Math.max(0, parsed);
  }
  return 0;
}

export const EXTRACTION_PROMPT = `Bạn là trợ lý AI hỗ trợ trích xuất chứng từ kế toán cho hộ kinh doanh tại Việt Nam theo Thông tư 152/2025/TT-BTC.
Nhiệm vụ của bạn là nhận diện chính xác tài liệu và trích xuất dữ liệu kế toán vào JSON có cấu trúc.

1. PHÂN LOẠI TÀI LIỆU (documentKind):
- 'single_document': Một chứng từ kế toán đơn lẻ (hóa đơn GTGT, hóa đơn bán hàng, phiếu thu, phiếu chi, 1 giấy nộp tiền, 1 ủy nhiệm chi, 1 biên lai, 1 thông báo giao dịch).
- 'bank_statement': Bảng sao kê tài khoản ngân hàng, sổ phụ ngân hàng, hoặc bảng lịch sử giao dịch nhiều dòng.
- 'transaction_list': Bảng kê giao dịch nội bộ, danh sách hóa đơn, hoặc bảng kê bán hàng/mua hàng nhiều dòng khác.

2. THÔNG TIN SAO KÊ (statementMetadata):
Nếu là sao kê ngân hàng: trích xuất tên ngân hàng (bankName), số tài khoản (accountNumber), kỳ sao kê (statementPeriod) nếu có trên văn bản.

3. DANH SÁCH GIAO DỊCH (transactions):
- Với single_document: mảng transactions chứa đúng 1 phần tử là chứng từ đó.
- Với bank_statement hoặc transaction_list: mảng transactions chứa TẤT CẢ các dòng giao dịch thực tế trên tài liệu (tối đa 100 dòng), không bỏ sót bất kỳ dòng giao dịch nào. Bỏ qua các dòng tiêu đề ngân hàng, số dư đầu kỳ, số dư cuối kỳ, tổng phát sinh và chữ ký.

CHI TIẾT MỖI GIAO DỊCH:
- transactionDate: Ngày giao dịch hoặc ngày chứng từ, định dạng YYYY-MM-DD.
- documentNumber: Số chứng từ, số hóa đơn, hoặc mã giao dịch ngân hàng / số tham chiếu (Ref No, Trace No, Trans No).
- description: Nội dung diễn giải chi tiết của giao dịch.
- direction: 'credit' (tiền vào / ghi có / phát sinh có), 'debit' (tiền ra / ghi nợ / phát sinh nợ), hoặc 'unknown'.
- amount: Số tiền giao dịch dưới dạng SỐ NGUYÊN VND (luôn là số dương > 0).
- transactionType:
  + QUY TẮC BẮT BUỘC: Với sao kê ngân hàng, TUYỆT ĐỐI KHÔNG tự động coi mọi món Tiền vào là Doanh thu hay mọi món Tiền ra là Chi phí!
  + Chỉ điền 'Doanh thu' nếu diễn giải có bằng chứng rõ ràng (ví dụ: bán hàng, thu tiền bán hàng, tiền hàng, doanh thu, thanh toán đơn hàng).
  + Chỉ điền 'Chi phí' nếu diễn giải có bằng chứng rõ ràng (ví dụ: tiền điện, tiền nước, tiền mạng, tiền thuê, mua hàng, tiền hàng nhập, chi phí, nộp thuế, phí ngân hàng).
  + Nếu diễn giải chung chung, chuyển khoản cá nhân, mã giao dịch (ví dụ: 'MBVCB...', 'chuyển tiền', 'rút tiền ATM', v.v.), hãy ĐỂ CHUỖI RỖNG "" để người dùng tự phân loại.
- paymentMethod: Với sao kê ngân hàng hoặc ủy nhiệm chi, điền 'Chuyển khoản'. Nếu phiếu thu/chi ghi TM thì 'Tiền mặt'. Nếu không rõ để "".
- partnerName: Tên đối tác (người gửi / người nhận) nếu có. Nếu không có để chuỗi rỗng "".
- partnerTaxCode: Mã số thuế đối tác nếu có. Nếu không có để chuỗi rỗng "".
- overallConfidence: Điểm tin cậy 0-100.
- fieldConfidence: Điểm tin cậy 0-100 cho từng trường (transactionDate, documentNumber, description, transactionType, paymentMethod, amount, partnerName, partnerTaxCode).
- warnings: Danh sách cảnh báo tiếng Việt nếu có dấu hiệu mờ, thiếu thông tin hoặc số liệu cần đối chiếu.
- missingFields: Danh sách các trường dữ liệu bị thiếu hoặc cần người dùng xác nhận.

QUY TẮC BẮT BUỘC:
- Không được bỏ sót giao dịch trong bảng sao kê hoặc bảng kê.
- Không bịa đặt số liệu, mã số thuế, tên đối tác hay kết luận pháp lý ngoài tài liệu.`;

export const EXTRACTION_REMINDER = `First classify the file as single_document, bank_statement, or transaction_list. For a statement/list, return EVERY readable transaction row in transactions (maximum 100), never a summary row. A bank row uses credit when positive, otherwise debit, otherwise amount; paymentMethod is Chuyển khoản. Credit/debit direction alone never proves Doanh thu/Chi phí. Leave uncertain transactionType, partnerName, partnerTaxCode blank with low confidence and a warning. Preserve the ordinary one-document workflow by returning exactly one transaction for single_document.`;

export const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    documentKind: {
      type: Type.STRING,
      description: 'single_document, bank_statement, hoặc transaction_list',
    },
    statementMetadata: {
      type: Type.OBJECT,
      properties: {
        bankName: { type: Type.STRING },
        accountNumber: { type: Type.STRING },
        statementPeriod: { type: Type.STRING },
      },
    },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    transactions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          transactionDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
          documentNumber: { type: Type.STRING },
          description: { type: Type.STRING },
          direction: { type: Type.STRING, description: 'credit, debit, hoặc unknown' },
          amount: { type: Type.NUMBER },
          transactionType: { type: Type.STRING },
          paymentMethod: { type: Type.STRING },
          partnerName: { type: Type.STRING },
          partnerTaxCode: { type: Type.STRING },
          overallConfidence: { type: Type.INTEGER },
          fieldConfidence: {
            type: Type.OBJECT,
            properties: {
              transactionDate: { type: Type.INTEGER },
              documentNumber: { type: Type.INTEGER },
              description: { type: Type.INTEGER },
              transactionType: { type: Type.INTEGER },
              paymentMethod: { type: Type.INTEGER },
              amount: { type: Type.INTEGER },
              partnerName: { type: Type.INTEGER },
              partnerTaxCode: { type: Type.INTEGER },
            },
          },
          warnings: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          missingFields: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'transactionDate',
          'documentNumber',
          'description',
          'amount',
          'transactionType',
          'paymentMethod',
          'overallConfidence',
        ],
      },
    },
  },
  required: ['documentKind', 'transactions'],
};

/** Chuẩn hóa kết quả thô của mô hình thành dữ liệu mà giao diện dùng. Không gọi mạng. */
export function normalizeExtraction(parsedData: any) {
  const clampConf = (val: any, defaultVal = 0) => {
    if (val === null || val === undefined) return defaultVal;
    const num = Number(val);
    if (isNaN(num)) return defaultVal;
    return Math.min(100, Math.max(0, Math.round(num)));
  };

  const docKindRaw = String(parsedData.documentKind || '').toLowerCase();
  const isStatement = docKindRaw.includes('statement') || docKindRaw.includes('sao_ke') || docKindRaw.includes('bank');
  const isList = docKindRaw.includes('list') || docKindRaw.includes('bang_ke');
  const detectedKind = isStatement ? 'bank_statement' : isList ? 'transaction_list' : 'single_document';

  const rawTransactions = Array.isArray(parsedData.transactions) ? parsedData.transactions : [];
  const normalizedCandidates: ExtractedCandidate[] = [];

  for (let i = 0; i < rawTransactions.length; i++) {
    const item = rawTransactions[i];
    const rawDate = item.transactionDate;
    const dateParsed = parseBankDate(rawDate);
    const transactionDate = dateParsed.date;

    const amount = parseDeterministicAmount(item.amount);
    const rawDesc = String(item.description || '').trim();
    const rawDocNum = String(item.documentNumber || '').trim();

    let direction: 'credit' | 'debit' | 'unknown' = 'unknown';
    if (item.direction === 'credit' || item.direction === 'debit') {
      direction = item.direction;
    }

    let paymentMethod: '' | 'Chuyển khoản' | 'Tiền mặt' = '';
    let payConf = 30;
    if (detectedKind === 'bank_statement') {
      paymentMethod = 'Chuyển khoản';
      payConf = 95;
    } else if (item.paymentMethod === 'Chuyển khoản' || item.paymentMethod === 'Tiền mặt') {
      paymentMethod = item.paymentMethod;
      payConf = clampConf(item.fieldConfidence?.paymentMethod, 85);
    }

    let transactionType: '' | 'Doanh thu' | 'Chi phí' = '';
    let typeConf = 30;
    const dLower = rawDesc.toLowerCase();
    const isRev = /\b(bán hàng|thu tiền bán|tiền hàng|khách trả tiền|doanh thu|thanh toán đơn hàng|tiền cọc mua hàng|bán lẻ|bán buôn|doanh số|phí dịch vụ thu|thu phí dịch vụ)\b/i.test(dLower);
    const isExp = /\b(tiền điện|tiền nước|tiền mạng|tiền internet|tiền thuê|mua hàng|mua nguyên vật liệu|nhập hàng|chi phí|trả tiền hàng|thanh toán nhà cung cấp|tiền lương|lương nhân viên|phí dịch vụ ngân hàng|phí chuyển tiền|phí duy trì|phí sms|lãi vay|nộp thuế|thuế môn bài|tiền cước)\b/i.test(dLower);

    if (isRev && !isExp) {
      transactionType = 'Doanh thu';
      typeConf = 85;
    } else if (isExp && !isRev) {
      transactionType = 'Chi phí';
      typeConf = 85;
    } else if (item.transactionType === 'Doanh thu' && detectedKind === 'single_document') {
      transactionType = 'Doanh thu';
      typeConf = clampConf(item.fieldConfidence?.transactionType, 80);
    } else if (item.transactionType === 'Chi phí' && detectedKind === 'single_document') {
      transactionType = 'Chi phí';
      typeConf = clampConf(item.fieldConfidence?.transactionType, 80);
    } else {
      transactionType = '';
      typeConf = 30;
    }

    const warnings: string[] = Array.isArray(item.warnings) ? [...item.warnings] : [];
    const missingFields: string[] = Array.isArray(item.missingFields) ? [...item.missingFields] : [];

    if (dateParsed.isAmbiguous && dateParsed.warning && !warnings.includes(dateParsed.warning)) {
      warnings.push(dateParsed.warning);
    }
    if (!transactionDate && !missingFields.includes('Ngày giao dịch')) missingFields.push('Ngày giao dịch');
    if (!rawDocNum && !missingFields.includes('Số chứng từ / Mã giao dịch')) missingFields.push('Số chứng từ / Mã giao dịch');
    if (!rawDesc && !missingFields.includes('Nội dung diễn giải')) missingFields.push('Nội dung diễn giải');
    if (!transactionType && !missingFields.includes('Loại giao dịch (cần phân loại)')) missingFields.push('Loại giao dịch (cần phân loại)');
    if (!paymentMethod && !missingFields.includes('Hình thức thanh toán')) missingFields.push('Hình thức thanh toán');
    if (amount <= 0 && !warnings.some(w => w.includes('0 đ'))) warnings.push('Số tiền chưa được xác định hoặc bằng 0 đ.');

    const dateConf = transactionDate ? (dateParsed.isAmbiguous ? 70 : 95) : 20;
    const docConf = rawDocNum ? 90 : 30;
    const descConf = rawDesc ? 95 : 20;
    const amountConf = amount > 0 ? 98 : 10;
    const partnerConf = item.partnerName ? 85 : 40;
    const taxConf = item.partnerTaxCode ? 85 : 30;

    const fieldConfidence = {
      transactionDate: dateConf,
      documentNumber: docConf,
      description: descConf,
      transactionType: typeConf,
      paymentMethod: payConf,
      amount: amountConf,
      partnerName: partnerConf,
      partnerTaxCode: taxConf,
    };

    const overallConfidence = clampConf(
      item.overallConfidence,
      Math.round([dateConf, descConf, amountConf, typeConf, payConf].reduce((a, b) => a + b, 0) / 5)
    );

    normalizedCandidates.push({
      sourceSheetName: 'Sheet1',
      rowNumber: i + 1,
      documentNumber: rawDocNum,
      transactionDate: transactionDate || rawDate,
      description: rawDesc,
      direction,
      transactionType,
      paymentMethod,
      amount,
      partnerName: String(item.partnerName || '').trim(),
      partnerTaxCode: String(item.partnerTaxCode || '').trim(),
      overallConfidence,
      fieldConfidence,
      warnings,
      missingFields,
    });
  }

  // If no candidates were returned by Gemini, produce fallback candidate
  if (normalizedCandidates.length === 0) {
    normalizedCandidates.push({
      sourceSheetName: 'Sheet1',
      rowNumber: 1,
      documentNumber: '',
      transactionDate: '',
      description: '',
      direction: 'unknown',
      transactionType: '',
      paymentMethod: '',
      amount: 0,
      partnerName: '',
      partnerTaxCode: '',
      overallConfidence: 10,
      fieldConfidence: {
        transactionDate: 0,
        documentNumber: 0,
        description: 0,
        transactionType: 0,
        paymentMethod: 0,
        amount: 0,
        partnerName: 0,
        partnerTaxCode: 0,
      },
      warnings: ['Không tìm thấy thông tin giao dịch rõ ràng trên chứng từ.'],
      missingFields: ['Ngày giao dịch', 'Số tiền', 'Nội dung diễn giải'],
    });
  }

  const first = normalizedCandidates[0];
  const finalKind = normalizedCandidates.length > 1 && detectedKind === 'single_document' ? 'transaction_list' : detectedKind;

  return {
    documentKind: finalKind,
    statementMetadata: parsedData.statementMetadata,
    sourceSheetName: first.sourceSheetName,
    rowNumber: first.rowNumber,
    transactionDate: first.transactionDate,
    documentNumber: first.documentNumber,
    description: first.description,
    direction: first.direction,
    transactionType: first.transactionType,
    paymentMethod: first.paymentMethod,
    amount: first.amount,
    partnerName: first.partnerName,
    partnerTaxCode: first.partnerTaxCode,
    overallConfidence: first.overallConfidence,
    fieldConfidence: first.fieldConfidence,
    warnings: [...(parsedData.warnings || []), ...(first.warnings || [])],
    missingFields: first.missingFields,
    candidates: normalizedCandidates,
  };
}
