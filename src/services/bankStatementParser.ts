import * as XLSX from 'xlsx';
import { ExtractedCandidate, StatementMetadata } from '../types';
import { parseBankDate, parseVNDAmount } from '../utils/validation';

export interface SkippedRow {
  rowNumber: number;
  sheetName: string;
  reason: string;
  rawSample?: string;
}

export interface BankStatementParseReport {
  totalSourceRows: number;
  validTransactionsCount: number;
  skippedRowsCount: number;
  skippedRows: SkippedRow[];
  totalCredit: number;
  totalDebit: number;
  warnings: string[];
  sourceSheetName: string;
  statementMetadata: StatementMetadata | null;
  candidates: ExtractedCandidate[];
}

const HEADER_PATTERNS = {
  date: [
    'ngày giao dịch', 'ngày gd', 'ngày hạch toán', 'ngày ghi sổ', 'ngày',
    'transaction date', 'posting date', 'value date', 'date', 'ngay gd', 'ngay'
  ],
  docNumber: [
    'số chứng từ', 'mã giao dịch', 'mã gd', 'số ct', 'transaction no',
    'transaction number', 'reference no', 'transaction id', 'ref no',
    'số hóa đơn', 'so hoa don', 'số tham chiếu', 'trace no', 'seq no'
  ],
  description: [
    'diễn giải', 'nội dung', 'nội dung giao dịch', 'chi tiết giao dịch',
    'details', 'description', 'narration', 'remark', 'lý do', 'thông tin giao dịch'
  ],
  credit: [
    'có', 'phát sinh có', 'tiền vào', 'credit', 'credit amount',
    'incoming', 'thu', 'tiền thu', 'phát sinh thu', 'ghi có', 'cr'
  ],
  debit: [
    'nợ', 'phát sinh nợ', 'tiền ra', 'debit', 'debit amount',
    'outgoing', 'chi', 'tiền chi', 'phát sinh chi', 'ghi nợ', 'dr'
  ],
  amount: [
    'số tiền', 'amount', 'transaction amount', 'giá trị', 'so tien',
    'phát sinh', 'số tiền giao dịch'
  ],
  balance: [
    'số dư', 'balance', 'account balance', 'số dư sau giao dịch', 'so du'
  ],
  partner: [
    'đối tác', 'người nhận', 'người gửi', 'đơn vị thụ hưởng', 'beneficiary',
    'sender', 'khách hàng', 'nhà cung cấp', 'partner', 'tên người hưởng'
  ],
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
  'tiền điện', 'tiền nước', 'tiền thuê', 'mua hàng', 'chi phí', 'phí quản lý',
  'phí duy trì', 'lãi vay', 'nộp thuế', 'mua nguyên vật liệu', 'nhập hàng', 'chi lương',
  'mua lá', 'mua sữa', 'mua bao bì', 'phi dich vu', 'phi ngan hang'
];

function classifyTypeFromDescription(desc: string, direction: 'credit' | 'debit' | 'unknown'): 'Doanh thu' | 'Chi phí' | '' {
  const lower = desc.toLowerCase().trim();
  
  // Explicit revenue indications
  if (direction === 'credit') {
    if (
      lower.startsWith('bán ') ||
      lower.includes(' bán ') ||
      lower.includes('bán hàng') ||
      lower.includes('thanh toán') ||
      lower.includes('thanh toan') ||
      lower.includes('tiền hàng') ||
      lower.includes('tien hang') ||
      lower.includes('doanh thu') ||
      lower.includes('thu tiền') ||
      lower.includes('thu tien') ||
      lower.includes('order') ||
      lower.includes('khách hàng') ||
      lower.includes('khach hang')
    ) {
      return 'Doanh thu';
    }
  }

  // Explicit expense indications
  if (direction === 'debit') {
    if (
      lower.startsWith('mua ') ||
      lower.includes(' mua ') ||
      lower.includes('tiền điện') ||
      lower.includes('tien dien') ||
      lower.includes('tiền nước') ||
      lower.includes('tien nuoc') ||
      lower.includes('tiền thuê') ||
      lower.includes('tien thue') ||
      lower.includes('chi phí') ||
      lower.includes('chi phi') ||
      lower.includes('phí') ||
      lower.includes('phi') ||
      lower.includes('lương') ||
      lower.includes('luong') ||
      lower.includes('nhập hàng') ||
      lower.includes('nhap hang') ||
      lower.includes('nộp thuế') ||
      lower.includes('nop thue') ||
      lower.includes('thanh toan') ||
      lower.includes('thanh toán')
    ) {
      return 'Chi phí';
    }
  }

  return '';
}

/**
 * Parses multi-row bank statements from Excel or CSV with high resilience.
 * Capable of handling thousands of rows, merged headers, debit/credit split,
 * and filtering summary/footer rows without failing.
 */
export function parseBankStatementBuffer(buffer: Buffer | Uint8Array | ArrayBuffer): BankStatementParseReport {
  const warnings: string[] = [];
  const skippedRows: SkippedRow[] = [];
  const candidates: ExtractedCandidate[] = [];

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  } catch (e: any) {
    return {
      totalSourceRows: 0,
      validTransactionsCount: 0,
      skippedRowsCount: 0,
      skippedRows: [],
      totalCredit: 0,
      totalDebit: 0,
      warnings: ['Không thể đọc cấu trúc tệp sao kê ngân hàng: ' + e.message],
      sourceSheetName: '',
      statementMetadata: null,
      candidates: [],
    };
  }

  let totalSourceRows = 0;
  let totalCredit = 0;
  let totalDebit = 0;
  let statementMetadata: StatementMetadata | null = null;
  let primarySheetName = '';

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows || rows.length === 0) continue;

    totalSourceRows += rows.length;
    if (!primarySheetName) primarySheetName = sheetName;

    // 1. Detect bank metadata from first 20 rows
    for (let r = 0; r < Math.min(20, rows.length); r++) {
      const rowStr = rows[r].map((c) => String(c)).join(' ');
      const lower = rowStr.toLowerCase();

      if (!statementMetadata) {
        if (
          lower.includes('ngân hàng') || lower.includes('bank') ||
          lower.includes('vietcombank') || lower.includes('techcombank') ||
          lower.includes('bidv') || lower.includes('vietinbank') ||
          lower.includes('mb bank') || lower.includes('acb') || lower.includes('tpbank')
        ) {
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

    // 2. Identify header row (allow headers at any row in top 60 rows)
    let headerRowIdx = -1;
    let colMap: ColumnMap = {};

    for (let r = 0; r < Math.min(60, rows.length); r++) {
      const row = rows[r];
      const curColMap: ColumnMap = {};

      for (let c = 0; c < row.length; c++) {
        const match = matchHeader(row[c]);
        if (match && !curColMap[match]) {
          curColMap[match] = c;
        }
      }

      // Check 2-row merged headers (e.g., row r has "Phát sinh", row r+1 has "Nợ" and "Có")
      if (r + 1 < rows.length) {
        const nextRow = rows[r + 1];
        for (let c = 0; c < nextRow.length; c++) {
          const match = matchHeader(nextRow[c]);
          if (match && !curColMap[match]) {
            curColMap[match] = c;
          }
        }
      }

      // Minimum requirement: Date column AND at least one amount column
      if (
        curColMap.dateCol !== undefined &&
        (curColMap.amountCol !== undefined || curColMap.creditCol !== undefined || curColMap.debitCol !== undefined)
      ) {
        headerRowIdx = r;
        colMap = curColMap;
        break;
      }
    }

    if (headerRowIdx === -1) {
      skippedRows.push({
        rowNumber: 0,
        sheetName,
        reason: 'Không tìm thấy dòng tiêu đề (Header) chứa cột Ngày và Số tiền trên trang tính này.',
      });
      continue;
    }

    // Check if next row was part of a two-row header
    const hasSubHeader = rows[headerRowIdx + 1] && rows[headerRowIdx + 1].some((c: any) => matchHeader(c));
    const startDataRow = headerRowIdx + (hasSubHeader ? 2 : 1);

    // 3. Parse data rows
    for (let r = startDataRow; r < rows.length; r++) {
      const row = rows[r];
      const rowNum = r + 1;

      // Skip completely empty rows
      if (!row || row.every((c: any) => c === '' || c === null || c === undefined)) {
        continue;
      }

      const rowStr = row.map((c: any) => String(c)).join(' ').toLowerCase();

      // Filter summary, opening balance, turnover, footer, and signature rows
      if (
        rowStr.includes('tổng cộng') ||
        rowStr.includes('cộng phát sinh') ||
        rowStr.includes('tổng phát sinh') ||
        rowStr.includes('tổng') ||
        rowStr.includes('total') ||
        rowStr.includes('số dư đầu kỳ') ||
        rowStr.includes('số dư cuối kỳ') ||
        rowStr.includes('số dư đầu') ||
        rowStr.includes('số dư cuối') ||
        rowStr.includes('opening balance') ||
        rowStr.includes('closing balance') ||
        rowStr.includes('người lập biểu') ||
        rowStr.includes('kế toán trưởng') ||
        rowStr.includes('giám đốc') ||
        rowStr.includes('trang ') ||
        rowStr.includes('page ')
      ) {
        skippedRows.push({
          rowNumber: rowNum,
          sheetName,
          reason: 'Dòng tổng kết, số dư lũy kế hoặc chữ ký cuối trang.',
          rawSample: rowStr.slice(0, 80),
        });
        continue;
      }

      // Parse Transaction Date
      const rawDate = colMap.dateCol !== undefined ? row[colMap.dateCol] : '';
      const dateResult = parseBankDate(rawDate);
      if (!dateResult.date) {
        skippedRows.push({
          rowNumber: rowNum,
          sheetName,
          reason: 'Không xác định được định dạng ngày giao dịch hợp lệ.',
          rawSample: String(rawDate || '').slice(0, 50),
        });
        continue;
      }

      // Parse Doc Number / Reference
      let docNumber = colMap.docNumberCol !== undefined ? String(row[colMap.docNumberCol] || '').trim() : '';
      let isGeneratedRef = false;
      if (!docNumber) {
        docNumber = `CT-${sheetName.replace(/[^a-zA-Z0-9]/g, '')}-${rowNum}`;
        isGeneratedRef = true;
      }

      // Parse Description
      const description = colMap.descriptionCol !== undefined ? String(row[colMap.descriptionCol] || '').trim() : '';

      // Parse Amount and Direction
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
      } else if (creditVal > 0 && debitVal > 0) {
        // Unusually both columns populated; prioritize higher or record ambiguity
        amount = creditVal;
        direction = 'credit';
      } else if (genericVal > 0) {
        amount = genericVal;
        direction = isGenericNeg ? 'debit' : 'credit';
      }

      if (amount <= 0) {
        skippedRows.push({
          rowNumber: rowNum,
          sheetName,
          reason: 'Số tiền bằng 0 hoặc không thể phân tích giá trị số tiền phát sinh.',
        });
        continue;
      }

      if (direction === 'credit') {
        totalCredit += amount;
      } else if (direction === 'debit') {
        totalDebit += amount;
      }

      // Partner identification
      const partnerName = colMap.partnerCol !== undefined ? String(row[colMap.partnerCol] || '').trim() : '';
      let partnerTaxCode = '';
      const taxMatch = description.match(/\b(0[0-9]{9}(?:-[0-9]{3})?)\b/);
      if (taxMatch) {
        partnerTaxCode = taxMatch[1];
      }

      // Classification
      const transactionType = classifyTypeFromDescription(description, direction);
      const rowWarnings: string[] = [];
      const missingFields: string[] = [];

      if (dateResult.isAmbiguous && dateResult.warning) {
        rowWarnings.push(dateResult.warning);
      }
      if (!transactionType) {
        rowWarnings.push('Chưa phân loại thu/chi. Cần người dùng kiểm tra trước khi ghi sổ.');
        missingFields.push('transactionType');
      }
      if (isGeneratedRef) {
        rowWarnings.push('Không có số chứng từ gốc, hệ thống đã tạo mã tham chiếu tự động.');
      }

      const fieldConfidence: Record<string, number> = {
        transactionDate: dateResult.isAmbiguous ? 65 : 95,
        documentNumber: isGeneratedRef ? 60 : 92,
        amount: 98,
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
        rowNumber: rowNum,
        documentNumber: docNumber,
        transactionDate: dateResult.date,
        description: description || 'Giao dịch ngân hàng',
        direction,
        transactionType,
        paymentMethod: 'Chuyển khoản',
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

  return {
    totalSourceRows,
    validTransactionsCount: candidates.length,
    skippedRowsCount: skippedRows.length,
    skippedRows,
    totalCredit,
    totalDebit,
    warnings,
    sourceSheetName: primarySheetName,
    statementMetadata,
    candidates,
  };
}
