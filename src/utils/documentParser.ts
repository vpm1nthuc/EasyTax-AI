import * as XLSX from 'xlsx';
import { ExtractedCandidate, StatementMetadata } from '../types';
import { parseBankDate, parseVNDAmount } from './validation';

export type { ExtractedCandidate, StatementMetadata };

export function checkSupportedFileType(fileName: string): { supported: boolean; error?: string } {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  if (ext === 'doc') {
    return {
      supported: false,
      error: 'Không hỗ trợ định dạng .doc (Microsoft Word cũ). Vui lòng dùng định dạng .docx, .xlsx, .csv hoặc PDF.',
    };
  }
  const supportedExts = ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'csv', 'txt', 'docx', 'xlsx', 'xls'];
  if (!supportedExts.includes(ext)) {
    return {
      supported: false,
      error: `Định dạng .${ext} không được hỗ trợ. Hệ thống hỗ trợ: JPG, PNG, PDF, CSV, DOCX, XLSX, XLS.`,
    };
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

// Normalized header lookup keywords
const HEADER_PATTERNS = {
  date: ['ngày giao dịch', 'ngày gd', 'ngày hạch toán', 'ngày', 'transaction date', 'posting date', 'value date', 'date', 'ngay'],
  docNumber: ['số chứng từ', 'mã giao dịch', 'mã gd', 'số ct', 'transaction no', 'transaction number', 'reference no', 'transaction id', 'ref no', 'số hóa đơn', 'so hoa don', 'số tham chiếu'],
  description: ['diễn giải', 'nội dung', 'nội dung giao dịch', 'chi tiết giao dịch', 'details', 'description', 'narration', 'remark', 'lý do'],
  credit: ['có', 'phát sinh có', 'tiền vào', 'credit', 'credit amount', 'incoming', 'thu', 'tiền thu', 'phát sinh thu'],
  debit: ['nợ', 'phát sinh nợ', 'tiền ra', 'debit', 'debit amount', 'outgoing', 'chi', 'tiền chi', 'phát sinh chi'],
  amount: ['số tiền', 'amount', 'transaction amount', 'giá trị', 'so tien', 'phát sinh'],
  balance: ['số dư', 'balance', 'account balance', 'số dư sau giao dịch', 'so du'],
  partner: ['đối tác', 'người nhận', 'người gửi', 'đơn vị thụ hưởng', 'beneficiary', 'sender', 'khách hàng', 'nhà cung cấp', 'partner'],
};

function normalizeHeaderStr(val: any): string {
  if (val === null || val === undefined) return '';
  return String(val).toLowerCase().trim().replace(/\s+/g, ' ');
}

interface ColumnMap {
  dateCol?: number;
  docNumberCol?: number;
  descriptionCol?: number;
  creditCol?: number;
  debitCol?: number;
  amountCol?: number;
  balanceCol?: number;
  partnerCol?: number;
}

function matchHeader(str: string): keyof ColumnMap | null {
  const norm = normalizeHeaderStr(str);
  if (!norm) return null;

  for (const p of HEADER_PATTERNS.date) {
    if (norm === p || norm.includes(p)) return 'dateCol';
  }
  for (const p of HEADER_PATTERNS.docNumber) {
    if (norm === p || norm.includes(p)) return 'docNumberCol';
  }
  for (const p of HEADER_PATTERNS.description) {
    if (norm === p || norm.includes(p)) return 'descriptionCol';
  }
  for (const p of HEADER_PATTERNS.credit) {
    if (norm === p || norm.includes(p)) return 'creditCol';
  }
  for (const p of HEADER_PATTERNS.debit) {
    if (norm === p || norm.includes(p)) return 'debitCol';
  }
  for (const p of HEADER_PATTERNS.partner) {
    if (norm === p || norm.includes(p)) return 'partnerCol';
  }
  for (const p of HEADER_PATTERNS.balance) {
    if (norm === p || norm.includes(p)) return 'balanceCol';
  }
  for (const p of HEADER_PATTERNS.amount) {
    if (norm === p || norm.includes(p)) return 'amountCol';
  }
  return null;
}

const REVENUE_KEYWORDS = [
  'bán hàng', 'thanh toán tiền hàng', 'thu tiền', 'doanh thu', 'khách hàng trả', 
  'tiền hàng', 'thu phí', 'bán chè', 'bán trà', 'order', 'thanh toan tien hang'
];

const EXPENSE_KEYWORDS = [
  'thanh toán tiền hàng', 'trả tiền hàng', 'tiền điện', 'tiền nước', 'tiền thuê', 'mua hàng', 'chi phí', 'phí quản lý',
  'phí duy trì', 'lãi vay', 'nộp thuế', 'mua nguyên vật liệu', 'nhập hàng', 'chi lương',
  'mua lá', 'mua sữa', 'mua bao bì', 'phi dich vu', 'phi ngan hang'
];

function classifyTypeFromDescription(desc: string, direction: 'credit' | 'debit' | 'unknown'): 'Doanh thu' | 'Chi phí' | '' {
  const lower = desc.toLowerCase();
  // Tiền ra không thể là doanh thu, tiền vào không thể là chi phí, dù nội dung có từ khóa.
  if (direction !== 'debit' && REVENUE_KEYWORDS.some((kw) => lower.includes(kw))) return 'Doanh thu';
  if (direction !== 'credit' && EXPENSE_KEYWORDS.some((kw) => lower.includes(kw))) return 'Chi phí';
  return '';
}

/** XLSX là tệp ZIP, XLS là tệp OLE; còn lại là văn bản CSV. */
function readWorkbook(buffer: Uint8Array | ArrayBuffer): XLSX.WorkBook {
  const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer;
  const isBinary =
    (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf);
  if (isBinary) return XLSX.read(bytes, { type: 'array', cellDates: false });
  // raw giữ nguyên "02/08/2026" và "5.600.000", không để thư viện hiểu theo kiểu Mỹ.
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  return XLSX.read(text, { type: 'string', raw: true });
}

/** Chọn MIME cho Gemini theo phần mở rộng khi trình duyệt không gửi loại tệp. */
export function resolveDocumentMime(mimeType: string | undefined, fileName: string): string {
  const mime = (mimeType || '').toLowerCase();
  const name = (fileName || '').toLowerCase();
  if (mime.includes('pdf') || name.endsWith('.pdf')) return 'application/pdf';
  if (mime.includes('png') || name.endsWith('.png')) return 'image/png';
  if (mime.includes('webp') || name.endsWith('.webp')) return 'image/webp';
  if (mime.startsWith('text/') || /\.(csv|txt)$/.test(name)) return 'text/plain';
  return 'image/jpeg';
}

export function parseExcelTransactions(buffer: Buffer | Uint8Array | ArrayBuffer): {
  documentKind: 'single_document' | 'bank_statement' | 'transaction_list';
  statementMetadata: StatementMetadata | null;
  warnings: string[];
  totalCandidateCount: number;
  candidates: ExtractedCandidate[];
  normalizedText: string;
} {
  const warnings: string[] = [];
  let workbook: XLSX.WorkBook;

  try {
    workbook = readWorkbook(buffer);
  } catch (e: any) {
    return {
      documentKind: 'single_document',
      statementMetadata: null,
      warnings: ['Không thể phân tích cấu trúc file Excel/CSV: ' + e.message],
      totalCandidateCount: 0,
      candidates: [],
      normalizedText: '',
    };
  }

  const candidates: ExtractedCandidate[] = [];
  let statementMetadata: StatementMetadata | null = null;
  let allText = '';

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    // Convert to array of rows
    const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows || rows.length === 0) continue;

    // Search for metadata (bank name, account number) in first 15 rows
    for (let r = 0; r < Math.min(15, rows.length); r++) {
      const rowStr = rows[r].map(c => String(c)).join(' ');
      allText += rowStr + '\n';

      const lower = rowStr.toLowerCase();
      if (!statementMetadata) {
        if (lower.includes('ngân hàng') || lower.includes('bank') || lower.includes('vietcombank') || lower.includes('techcombank') || lower.includes('bidv') || lower.includes('vietinbank') || lower.includes('mb bank') || lower.includes('acb') || lower.includes('tpbank')) {
          statementMetadata = { bankName: rowStr.trim() };
        }
      }
      if (statementMetadata && !statementMetadata.accountNumber) {
        const accMatch = rowStr.match(/(?:tài khoản|stk|account no|account number)[:\s]+([0-9]{8,16})/i);
        if (accMatch) {
          statementMetadata.accountNumber = accMatch[1];
        }
      }
    }

    // Find header row in first 50 rows
    let headerRowIdx = -1;
    let colMap: ColumnMap = {};

    for (let r = 0; r < Math.min(50, rows.length); r++) {
      const row = rows[r];
      let matches = 0;
      const curColMap: ColumnMap = {};

      for (let c = 0; c < row.length; c++) {
        const cell = row[c];
        const match = matchHeader(cell);
        if (match && curColMap[match] === undefined) {
          curColMap[match] = c;
          matches++;
        }
      }

      // Check two-row header: if next row has sub-headers (like Nợ/Có under Phát sinh)
      if (r + 1 < rows.length) {
        const nextRow = rows[r + 1];
        for (let c = 0; c < nextRow.length; c++) {
          const cell = nextRow[c];
          const match = matchHeader(cell);
          if (match && curColMap[match] === undefined) {
            curColMap[match] = c;
            matches++;
          }
        }
      }

      // If we have at least date, and (amount or credit or debit)
      if (curColMap.dateCol !== undefined && (curColMap.amountCol !== undefined || curColMap.creditCol !== undefined || curColMap.debitCol !== undefined)) {
        headerRowIdx = r;
        colMap = curColMap;
        break;
      }
    }

    if (headerRowIdx === -1) {
      continue;
    }

    // Process data rows starting after header (or 2-row header)
    const startDataRow = headerRowIdx + (rows[headerRowIdx + 1] && rows[headerRowIdx + 1].some(c => matchHeader(c)) ? 2 : 1);

    for (let r = startDataRow; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.every(c => c === '' || c === null || c === undefined)) continue;

      const rowStr = row.map(c => String(c)).join(' ').toLowerCase();

      // Skip summary / total rows
      if (rowStr.includes('tổng cộng') || rowStr.includes('cộng phát sinh') || rowStr.includes('tổng') || rowStr.includes('total') || rowStr.includes('số dư đầu kỳ') || rowStr.includes('số dư cuối kỳ') || rowStr.includes('opening balance') || rowStr.includes('closing balance')) {
        continue;
      }

      // Extract date
      const rawDate = colMap.dateCol !== undefined ? row[colMap.dateCol] : '';
      const dateResult = parseBankDate(rawDate);
      if (!dateResult.date) {
        continue; // Non-data row
      }

      // Extract reference / doc number
      let docNumber = colMap.docNumberCol !== undefined ? String(row[colMap.docNumberCol] || '').trim() : '';
      if (!docNumber) {
        docNumber = `CT-${sheetName.replace(/[^a-zA-Z0-9]/g, '')}-${r + 1}`;
      }

      // Extract description
      const description = colMap.descriptionCol !== undefined ? String(row[colMap.descriptionCol] || '').trim() : '';

      // Extract amounts
      let creditVal = 0;
      let debitVal = 0;
      let genericVal = 0;
      let isGenericNeg = false;

      if (colMap.creditCol !== undefined) {
        const cParsed = parseVNDAmount(row[colMap.creditCol]);
        creditVal = cParsed.amount;
      }
      if (colMap.debitCol !== undefined) {
        const dParsed = parseVNDAmount(row[colMap.debitCol]);
        debitVal = dParsed.amount;
      }
      if (colMap.amountCol !== undefined) {
        const aParsed = parseVNDAmount(row[colMap.amountCol]);
        genericVal = aParsed.amount;
        isGenericNeg = aParsed.isNegative;
      }

      let amount = 0;
      let direction: 'credit' | 'debit' | 'unknown' = 'unknown';

      if (creditVal > 0 && debitVal === 0) {
        amount = creditVal;
        direction = 'credit';
      } else if (debitVal > 0 && creditVal === 0) {
        amount = debitVal;
        direction = 'debit';
      } else if (genericVal > 0) {
        amount = genericVal;
        direction = isGenericNeg ? 'debit' : 'credit';
      }

      if (amount <= 0) continue;

      // Extract partner
      const partnerName = colMap.partnerCol !== undefined ? String(row[colMap.partnerCol] || '').trim() : '';
      let partnerTaxCode = '';
      const taxMatch = description.match(/\b(0[0-9]{9}(?:-[0-9]{3})?)\b/);
      if (taxMatch) {
        partnerTaxCode = taxMatch[1];
      }

      // Classify type based on strict evidence
      const transactionType = classifyTypeFromDescription(description, direction);
      const paymentMethod = 'Chuyển khoản';

      const rowWarnings: string[] = [];
      const missingFields: string[] = [];

      if (dateResult.isAmbiguous && dateResult.warning) {
        rowWarnings.push(dateResult.warning);
      }
      if (!transactionType) {
        rowWarnings.push('Chưa xác định rõ loại thu/chi. Vui lòng phân loại thủ công.');
        missingFields.push('transactionType');
      }
      if (!description) {
        rowWarnings.push('Thiếu diễn giải giao dịch.');
        missingFields.push('description');
      }

      // Compute field confidence
      const fieldConfidence: Record<string, number> = {
        transactionDate: dateResult.isAmbiguous ? 65 : 95,
        documentNumber: docNumber.startsWith('CT-') ? 60 : 90,
        amount: 95,
        description: description.length > 5 ? 90 : 60,
        transactionType: transactionType ? 85 : 40,
        paymentMethod: 95,
        partnerName: partnerName ? 80 : 50,
        partnerTaxCode: partnerTaxCode ? 90 : 50,
      };

      const overallConfidence = Math.round(
        Object.values(fieldConfidence).reduce((a, b) => a + b, 0) / Object.values(fieldConfidence).length
      );

      candidates.push({
        sourceSheetName: sheetName,
        rowNumber: r + 1,
        documentNumber: docNumber,
        transactionDate: dateResult.date,
        description: description || 'Giao dịch ngân hàng',
        direction,
        transactionType,
        paymentMethod,
        amount,
        partnerName,
        partnerTaxCode,
        overallConfidence,
        fieldConfidence,
        warnings: rowWarnings,
        missingFields,
      });
    }
  }

  const documentKind = candidates.length > 1 ? 'bank_statement' : 'single_document';

  return {
    documentKind,
    statementMetadata,
    warnings,
    totalCandidateCount: candidates.length,
    candidates,
    normalizedText: allText,
  };
}

