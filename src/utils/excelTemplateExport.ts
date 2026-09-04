import ExcelJS from 'exceljs';
import { BookEntry } from '../types';

export interface BusinessExportInfo {
  businessName: string;
  taxCode: string;
  address: string;
  businessLocation: string;
  legalLabel?: string;
  legalSubtitle?: string;
}

export interface ExportOptions {
  includeZeroDays?: boolean;
  includeTotals?: boolean;
  includeDrafts?: boolean;
  highlightReview?: boolean;
  startDate?: string;
  endDate?: string;
}

/**
 * Sanitizes sheet names to comply with Excel requirements:
 * Max 31 chars, no invalid characters: \ / ? * [ ] :
 */
export function sanitizeSheetName(name: string): string {
  if (!name) return 'Sheet1';
  let safe = name.replace(/[\\/?*[\]:]/g, '-').trim();
  if (safe.length > 31) {
    safe = safe.substring(0, 31);
  }
  return safe || 'Sheet1';
}

/**
 * Formats a YYYY-MM-DD date into safe sheet name for S1a (e.g. 28-02)
 */
export function getSafeDaySheetName(dateStr: string): string {
  if (!dateStr) return '01-01';
  const parts = dateStr.split('-');
  if (parts.length >= 3) {
    const day = parts[2].padStart(2, '0');
    const month = parts[1].padStart(2, '0');
    return `${day}-${month}`;
  }
  return sanitizeSheetName(dateStr);
}

/**
 * Formats a month number into safe sheet name for S2a (e.g. THANG 1, THANG 2)
 */
export function getSafeMonthSheetName(monthOrDateStr: string | number): string {
  let monthNum = 1;
  if (typeof monthOrDateStr === 'number') {
    monthNum = monthOrDateStr;
  } else if (typeof monthOrDateStr === 'string') {
    const parts = monthOrDateStr.split('-');
    if (parts.length >= 2) {
      monthNum = parseInt(parts[1], 10) || 1;
    } else {
      monthNum = parseInt(monthOrDateStr, 10) || 1;
    }
  }
  return `THANG ${monthNum}`;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  bottom: { style: 'thin' },
  right: { style: 'thin' },
};

const DOUBLE_BOTTOM_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  bottom: { style: 'double' },
  right: { style: 'thin' },
};

/**
 * Generates an ExcelJS Workbook following Template S1a-HKD
 * Sổ chi tiết doanh thu bán hàng hóa, dịch vụ theo Thông tư 152/2025/TT-BTC
 * Each selected day gets one worksheet.
 */
export function buildS1aWorkbook(
  entries: BookEntry[],
  businessInfo: BusinessExportInfo,
  selectedDates: string[],
  options: ExportOptions = {}
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KêDễ AI';
  workbook.created = new Date();

  const includeTotals = options.includeTotals !== false;
  const includeZeroDays = !!options.includeZeroDays;
  const includeDrafts = !!options.includeDrafts;
  const highlightReview = !!options.highlightReview;

  // Filter relevant revenue entries
  let validEntries = entries.filter((e) => {
    if (!includeDrafts && e.status !== 'confirmed') return false;
    return e.transactionType === 'Doanh thu';
  });

  if (options.startDate) {
    validEntries = validEntries.filter((e) => (e.transactionDate || '').slice(0, 10) >= options.startDate!);
  }
  if (options.endDate) {
    validEntries = validEntries.filter((e) => (e.transactionDate || '').slice(0, 10) <= options.endDate!);
  }

  // Group entries by date (YYYY-MM-DD)
  const entriesByDate = new Map<string, BookEntry[]>();
  for (const entry of validEntries) {
    const d = (entry.transactionDate || '').slice(0, 10);
    if (!d) continue;
    if (!entriesByDate.has(d)) entriesByDate.set(d, []);
    entriesByDate.get(d)!.push(entry);
  }

  // Determine which dates to generate sheets for
  let datesToRender: string[] = [];
  if (selectedDates && selectedDates.length > 0) {
    datesToRender = selectedDates;
  } else {
    datesToRender = Array.from(entriesByDate.keys()).sort();
  }

  // If includeZeroDays is false, only keep dates that actually have transactions
  if (!includeZeroDays) {
    datesToRender = datesToRender.filter((d) => (entriesByDate.get(d) || []).length > 0);
  }

  if (datesToRender.length === 0) {
    // If no entries, create at least one placeholder sheet
    const sheet = workbook.addWorksheet('S1a-HKD');
    sheet.getCell('A1').value = 'Không có dữ liệu phát sinh trong kỳ đã chọn.';
    return workbook;
  }

  const usedSheetNames = new Set<string>();

  for (const dateStr of datesToRender) {
    let rawSheetName = getSafeDaySheetName(dateStr);
    let sheetName = rawSheetName;
    let counter = 2;
    while (usedSheetNames.has(sheetName)) {
      sheetName = `${rawSheetName}-${counter}`;
      counter++;
    }
    usedSheetNames.add(sheetName);

    const sheet = workbook.addWorksheet(sheetName);

    // Setup column widths
    sheet.columns = [
      { key: 'colA', width: 16 }, // Ngày tháng
      { key: 'colB', width: 48 }, // Giao dịch
      { key: 'colC', width: 22 }, // Số tiền
    ];

    // 1. Header Information (Left: Business profile, Right: Legal notice)
    sheet.getCell('A1').value = `HỘ, CÁ NHÂN KINH DOANH: ${businessInfo.businessName || ''}`;
    sheet.getCell('A1').font = { name: 'Times New Roman', size: 11, bold: true };

    sheet.getCell('A2').value = `Địa chỉ: ${businessInfo.address || ''}`;
    sheet.getCell('A2').font = { name: 'Times New Roman', size: 11 };

    sheet.getCell('A3').value = `Mã số thuế: ${businessInfo.taxCode || ''}`;
    sheet.getCell('A3').font = { name: 'Times New Roman', size: 11 };

    sheet.getCell('C1').value = businessInfo.legalLabel || 'Mẫu số S1a-HKD';
    sheet.getCell('C1').font = { name: 'Times New Roman', size: 11, bold: true };
    sheet.getCell('C1').alignment = { horizontal: 'right' };

    sheet.getCell('C2').value = businessInfo.legalSubtitle || '(Kèm theo Thông tư số 152/2025/TT-BTC ngày 31 tháng 12 năm 2025 của Bộ trưởng Bộ Tài chính)';
    sheet.getCell('C2').font = { name: 'Times New Roman', size: 9, italic: true };
    sheet.getCell('C2').alignment = { horizontal: 'right', wrapText: true };

    // 2. Main Title
    sheet.mergeCells('A5:C5');
    const titleCell = sheet.getCell('A5');
    titleCell.value = 'SỔ CHI TIẾT DOANH THU BÁN HÀNG HÓA, DỊCH VỤ';
    titleCell.font = { name: 'Times New Roman', size: 13, bold: true };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.mergeCells('A6:C6');
    const locCell = sheet.getCell('A6');
    locCell.value = `Địa điểm kinh doanh: ${businessInfo.businessLocation || businessInfo.address || ''}`;
    locCell.font = { name: 'Times New Roman', size: 11, italic: true };
    locCell.alignment = { horizontal: 'center' };

    // Parse date for title subtitle
    const [yyyy, mm, dd] = (dateStr || '').split('-');
    sheet.mergeCells('A7:C7');
    const dateTitleCell = sheet.getCell('A7');
    dateTitleCell.value = `Ngày ${dd || '...'} tháng ${mm || '...'} năm ${yyyy || '...'}`;
    dateTitleCell.font = { name: 'Times New Roman', size: 11, italic: true };
    dateTitleCell.alignment = { horizontal: 'center' };

    // 3. Table Header
    const headerRowNumber = 9;
    const headerRow = sheet.getRow(headerRowNumber);
    headerRow.values = ['Ngày tháng', 'Giao dịch', 'Số tiền'];
    headerRow.font = { name: 'Times New Roman', size: 11, bold: true };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= 3; c++) {
      const cell = headerRow.getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF4F7FA' },
      };
    }

    // Column numbers row (A, B, 1)
    const codeRowNumber = 10;
    const codeRow = sheet.getRow(codeRowNumber);
    codeRow.values = ['A', 'B', '1'];
    codeRow.font = { name: 'Times New Roman', size: 10, italic: true };
    codeRow.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 1; c <= 3; c++) {
      const cell = codeRow.getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF4F7FA' },
      };
    }

    // 4. Data Rows
    const dayEntries = entriesByDate.get(dateStr) || [];
    let currentRow = 11;
    const startDataRow = currentRow;

    if (dayEntries.length === 0) {
      // Empty day row
      const emptyRow = sheet.getRow(currentRow);
      emptyRow.values = [`${dd || ''}/${mm || ''}`, 'Không có giao dịch phát sinh', 0];
      emptyRow.font = { name: 'Times New Roman', size: 11 };
      emptyRow.getCell(1).alignment = { horizontal: 'center' };
      emptyRow.getCell(2).alignment = { horizontal: 'left' };
      emptyRow.getCell(3).alignment = { horizontal: 'right' };
      emptyRow.getCell(3).numFmt = '#,##0';
      for (let c = 1; c <= 3; c++) emptyRow.getCell(c).border = THIN_BORDER;
      currentRow++;
    } else {
      for (const entry of dayEntries) {
        const row = sheet.getRow(currentRow);
        const dayFormatted = `${dd || ''}/${mm || ''}`;
        
        // Transaction description format: “[description] ([payment method])”
        let desc = entry.description || '';
        if (entry.paymentMethod) {
          desc = `${desc} (${entry.paymentMethod})`;
        }
        if (entry.status === 'draft') {
          desc = `[BẢN NHÁP] ${desc}`;
        }

        row.values = [dayFormatted, desc, entry.amount || 0];
        row.font = { name: 'Times New Roman', size: 11 };
        row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
        row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        row.getCell(3).alignment = { horizontal: 'right', vertical: 'middle' };
        row.getCell(3).numFmt = '#,##0';

        for (let c = 1; c <= 3; c++) {
          const cell = row.getCell(c);
          cell.border = THIN_BORDER;
          if (highlightReview && (entry.status === 'draft' || entry.source === 'gemini')) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFFFF3CD' }, // soft amber
            };
          }
        }

        currentRow++;
      }
    }

    const endDataRow = currentRow - 1;

    // 5. Total Row
    if (includeTotals) {
      const totalRow = sheet.getRow(currentRow);
      totalRow.getCell(1).value = 'Tổng cộng';
      totalRow.getCell(2).value = '';
      totalRow.font = { name: 'Times New Roman', size: 11, bold: true };

      // Excel deterministic formula for total
      const totalCell = totalRow.getCell(3);
      totalCell.value = {
        formula: `SUM(C${startDataRow}:C${endDataRow})`,
        result: dayEntries.reduce((sum, e) => sum + (e.amount || 0), 0),
      };
      totalCell.numFmt = '#,##0';
      totalCell.font = { name: 'Times New Roman', size: 11, bold: true };
      totalCell.alignment = { horizontal: 'right' };

      for (let c = 1; c <= 3; c++) {
        totalRow.getCell(c).border = DOUBLE_BOTTOM_BORDER;
      }
      currentRow++;
    }

    // 6. Footer Signature
    currentRow += 2;
    const now = new Date();
    const footerDateRow = sheet.getRow(currentRow);
    footerDateRow.getCell(2).value = '';
    footerDateRow.getCell(3).value = `Ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}`;
    footerDateRow.getCell(3).font = { name: 'Times New Roman', size: 11, italic: true };
    footerDateRow.getCell(3).alignment = { horizontal: 'center' };
    currentRow++;

    const footerTitleRow = sheet.getRow(currentRow);
    footerTitleRow.getCell(3).value = 'NGƯỜI ĐẠI DIỆN HỘ KINH DOANH/CÁ NHÂN KINH DOANH';
    footerTitleRow.getCell(3).font = { name: 'Times New Roman', size: 11, bold: true };
    footerTitleRow.getCell(3).alignment = { horizontal: 'center' };
    currentRow++;

    const footerSignRow = sheet.getRow(currentRow);
    footerSignRow.getCell(3).value = '(Ký, ghi rõ họ tên)';
    footerSignRow.getCell(3).font = { name: 'Times New Roman', size: 10, italic: true };
    footerSignRow.getCell(3).alignment = { horizontal: 'center' };
  }

  // Monthly summary tabs for S1a: e.g. TONG THANG 2, TONG THANG 3
  const monthsInS1a = Array.from(new Set(datesToRender.map((d) => d.slice(0, 7)))).sort();
  for (const mStr of monthsInS1a) {
    const [mY, mM] = mStr.split('-');
    const monthNum = parseInt(mM, 10) || 1;
    let rawSummaryName = sanitizeSheetName(`TONG THANG ${monthNum}`);
    let summarySheetName = rawSummaryName;
    let counter = 2;
    while (usedSheetNames.has(summarySheetName)) {
      summarySheetName = `${rawSummaryName}-${counter}`;
      counter++;
    }
    usedSheetNames.add(summarySheetName);

    const sumSheet = workbook.addWorksheet(summarySheetName);
    sumSheet.columns = [
      { key: 'colA', width: 18 },
      { key: 'colB', width: 20 },
      { key: 'colC', width: 25 },
    ];

    sumSheet.mergeCells('A1:C1');
    const tCell = sumSheet.getCell('A1');
    tCell.value = `BẢNG TỔNG HỢP DOANH THU THÁNG ${monthNum}/${mY}`;
    tCell.font = { name: 'Times New Roman', size: 13, bold: true };
    tCell.alignment = { horizontal: 'center' };

    sumSheet.mergeCells('A2:C2');
    const bCell = sumSheet.getCell('A2');
    bCell.value = `Hộ kinh doanh: ${businessInfo.businessName || ''} - MST: ${businessInfo.taxCode || ''}`;
    bCell.font = { name: 'Times New Roman', size: 11, italic: true };
    bCell.alignment = { horizontal: 'center' };

    const hRow = sumSheet.getRow(4);
    hRow.values = ['Ngày tháng', 'Số giao dịch', 'Tổng doanh thu'];
    hRow.font = { name: 'Times New Roman', size: 11, bold: true };
    hRow.alignment = { horizontal: 'center' };
    for (let c = 1; c <= 3; c++) {
      hRow.getCell(c).border = THIN_BORDER;
      hRow.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F7FA' } };
    }

    const cRow = sumSheet.getRow(5);
    cRow.values = ['A', 'B', '1'];
    cRow.font = { name: 'Times New Roman', size: 10, italic: true };
    cRow.alignment = { horizontal: 'center' };
    for (let c = 1; c <= 3; c++) {
      cRow.getCell(c).border = THIN_BORDER;
      cRow.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F7FA' } };
    }

    const monthDays = datesToRender.filter((d) => d.startsWith(mStr));
    let sRowIdx = 6;
    const startSumDataRow = sRowIdx;

    for (const dayStr of monthDays) {
      const dEntries = entriesByDate.get(dayStr) || [];
      const dParts = dayStr.split('-');
      const dayFormatted = `${dParts[2]}/${dParts[1]}/${dParts[0]}`;
      const daySum = dEntries.reduce((sum, e) => sum + (e.amount || 0), 0);

      const r = sumSheet.getRow(sRowIdx);
      r.values = [dayFormatted, dEntries.length, daySum];
      r.font = { name: 'Times New Roman', size: 11 };
      r.getCell(1).alignment = { horizontal: 'center' };
      r.getCell(2).alignment = { horizontal: 'center' };
      r.getCell(3).alignment = { horizontal: 'right' };
      r.getCell(3).numFmt = '#,##0';
      for (let c = 1; c <= 3; c++) r.getCell(c).border = THIN_BORDER;
      sRowIdx++;
    }

    const endSumDataRow = sRowIdx - 1;

    if (includeTotals && monthDays.length > 0) {
      const totRow = sumSheet.getRow(sRowIdx);
      totRow.getCell(1).value = `Tổng cộng tháng ${monthNum}`;
      totRow.getCell(2).value = '';
      totRow.font = { name: 'Times New Roman', size: 11, bold: true };

      const totCell = totRow.getCell(3);
      totCell.value = {
        formula: `SUM(C${startSumDataRow}:C${endSumDataRow})`,
        result: validEntries.filter((e) => (e.transactionDate || '').startsWith(mStr)).reduce((s, e) => s + (e.amount || 0), 0),
      };
      totCell.font = { name: 'Times New Roman', size: 11, bold: true };
      totCell.alignment = { horizontal: 'right' };
      totCell.numFmt = '#,##0';
      for (let c = 1; c <= 3; c++) totRow.getCell(c).border = DOUBLE_BOTTOM_BORDER;
    }
  }

  return workbook;
}

/**
 * Generates an ExcelJS Workbook following Template S2a-HKD
 * Sổ doanh thu bán hàng hóa, dịch vụ theo Thông tư 152/2025/TT-BTC
 * One worksheet per selected month (THANG 1, THANG 2, ...).
 */
export function buildS2aWorkbook(
  entries: BookEntry[],
  businessInfo: BusinessExportInfo,
  selectedMonths: string[], // Format: ['2026-01', '2026-02']
  options: ExportOptions = {}
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KêDễ AI';
  workbook.created = new Date();

  const includeTotals = options.includeTotals !== false;
  const includeDrafts = !!options.includeDrafts;
  const highlightReview = !!options.highlightReview;

  // Filter revenue entries
  let validEntries = entries.filter((e) => {
    if (!includeDrafts && e.status !== 'confirmed') return false;
    return e.transactionType === 'Doanh thu';
  });

  if (options.startDate) {
    validEntries = validEntries.filter((e) => (e.transactionDate || '').slice(0, 10) >= options.startDate!);
  }
  if (options.endDate) {
    validEntries = validEntries.filter((e) => (e.transactionDate || '').slice(0, 10) <= options.endDate!);
  }

  // Group entries by month (YYYY-MM)
  const entriesByMonth = new Map<string, BookEntry[]>();
  for (const entry of validEntries) {
    const m = (entry.transactionDate || '').slice(0, 7);
    if (!m) continue;
    if (!entriesByMonth.has(m)) entriesByMonth.set(m, []);
    entriesByMonth.get(m)!.push(entry);
  }

  let monthsToRender: string[] = [];
  if (selectedMonths && selectedMonths.length > 0) {
    monthsToRender = selectedMonths;
  } else {
    monthsToRender = Array.from(entriesByMonth.keys()).sort();
  }

  if (monthsToRender.length === 0) {
    const sheet = workbook.addWorksheet('THANG 1');
    sheet.getCell('A1').value = 'Không có dữ liệu doanh thu phát sinh trong kỳ đã chọn.';
    return workbook;
  }

  const usedSheetNames = new Set<string>();

  for (const monthStr of monthsToRender) {
    const [yyyy, mm] = monthStr.split('-');
    const monthNum = parseInt(mm, 10) || 1;
    let baseSheetName = `THANG ${monthNum}`;
    let sheetName = baseSheetName;
    let counter = 2;
    while (usedSheetNames.has(sheetName)) {
      sheetName = `${baseSheetName}-${counter}`;
      counter++;
    }
    usedSheetNames.add(sheetName);

    const sheet = workbook.addWorksheet(sheetName);

    // Columns: A. Số hiệu, B. Ngày tháng, C. Diễn giải, D. Số tiền
    sheet.columns = [
      { key: 'colA', width: 18 }, // Số hiệu
      { key: 'colB', width: 16 }, // Ngày, tháng
      { key: 'colC', width: 45 }, // Diễn giải
      { key: 'colD', width: 22 }, // Số tiền
    ];

    // 1. Business Header
    sheet.getCell('A1').value = `HỘ, CÁ NHÂN KINH DOANH: ${businessInfo.businessName || ''}`;
    sheet.getCell('A1').font = { name: 'Times New Roman', size: 11, bold: true };

    sheet.getCell('A2').value = `Địa chỉ: ${businessInfo.address || ''}`;
    sheet.getCell('A2').font = { name: 'Times New Roman', size: 11 };

    sheet.getCell('A3').value = `Mã số thuế: ${businessInfo.taxCode || ''}`;
    sheet.getCell('A3').font = { name: 'Times New Roman', size: 11 };

    sheet.getCell('D1').value = businessInfo.legalLabel || 'Mẫu số S2a-HKD';
    sheet.getCell('D1').font = { name: 'Times New Roman', size: 11, bold: true };
    sheet.getCell('D1').alignment = { horizontal: 'right' };

    sheet.getCell('D2').value = businessInfo.legalSubtitle || '(Kèm theo Thông tư số 152/2025/TT-BTC ngày 31 tháng 12 năm 2025 của Bộ trưởng Bộ Tài chính)';
    sheet.getCell('D2').font = { name: 'Times New Roman', size: 9, italic: true };
    sheet.getCell('D2').alignment = { horizontal: 'right', wrapText: true };

    // 2. Title
    sheet.mergeCells('A5:D5');
    const titleCell = sheet.getCell('A5');
    titleCell.value = 'SỔ DOANH THU BÁN HÀNG HÓA, DỊCH VỤ';
    titleCell.font = { name: 'Times New Roman', size: 13, bold: true };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.mergeCells('A6:D6');
    const locCell = sheet.getCell('A6');
    locCell.value = `Địa điểm kinh doanh: ${businessInfo.businessLocation || businessInfo.address || ''}`;
    locCell.font = { name: 'Times New Roman', size: 11, italic: true };
    locCell.alignment = { horizontal: 'center' };

    sheet.mergeCells('A7:D7');
    const periodCell = sheet.getCell('A7');
    periodCell.value = `Kỳ kê khai: Tháng ${monthNum}/${yyyy || new Date().getFullYear()}`;
    periodCell.font = { name: 'Times New Roman', size: 11, italic: true };
    periodCell.alignment = { horizontal: 'center' };

    // 3. Table Header
    const headerRowNumber = 9;
    const headerRow = sheet.getRow(headerRowNumber);
    headerRow.values = ['Số hiệu', 'Ngày, tháng', 'Diễn giải', 'Số tiền'];
    headerRow.font = { name: 'Times New Roman', size: 11, bold: true };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= 4; c++) {
      const cell = headerRow.getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF4F7FA' },
      };
    }

    // Code row: A, B, C, 1
    const codeRowNumber = 10;
    const codeRow = sheet.getRow(codeRowNumber);
    codeRow.values = ['A', 'B', 'C', '1'];
    codeRow.font = { name: 'Times New Roman', size: 10, italic: true };
    codeRow.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 1; c <= 4; c++) {
      const cell = codeRow.getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF4F7FA' },
      };
    }

    // 4. Data Rows
    const monthEntries = entriesByMonth.get(monthStr) || [];
    let currentRow = 11;
    const startDataRow = currentRow;

    if (monthEntries.length === 0) {
      const emptyRow = sheet.getRow(currentRow);
      emptyRow.values = ['-', '-', 'Không có dữ liệu phát sinh trong tháng', 0];
      emptyRow.font = { name: 'Times New Roman', size: 11 };
      emptyRow.getCell(1).alignment = { horizontal: 'center' };
      emptyRow.getCell(2).alignment = { horizontal: 'center' };
      emptyRow.getCell(3).alignment = { horizontal: 'left' };
      emptyRow.getCell(4).alignment = { horizontal: 'right' };
      emptyRow.getCell(4).numFmt = '#,##0';
      for (let c = 1; c <= 4; c++) emptyRow.getCell(c).border = THIN_BORDER;
      currentRow++;
    } else {
      // Sort entries by date ascending
      const sortedEntries = [...monthEntries].sort((a, b) => (a.transactionDate > b.transactionDate ? 1 : -1));

      for (const entry of sortedEntries) {
        const row = sheet.getRow(currentRow);
        const docNo = entry.documentNumber || '-';
        
        let dateFormatted = entry.transactionDate || '';
        const dParts = dateFormatted.split('-');
        if (dParts.length === 3) {
          dateFormatted = `${dParts[2]}/${dParts[1]}`;
        }

        let desc = entry.description || '';
        if (entry.paymentMethod) {
          desc = `${desc} (${entry.paymentMethod})`;
        }
        if (entry.status === 'draft') {
          desc = `[BẢN NHÁP] ${desc}`;
        }

        row.values = [docNo, dateFormatted, desc, entry.amount || 0];
        row.font = { name: 'Times New Roman', size: 11 };
        row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
        row.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
        row.getCell(3).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        row.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
        row.getCell(4).numFmt = '#,##0';

        for (let c = 1; c <= 4; c++) {
          const cell = row.getCell(c);
          cell.border = THIN_BORDER;
          if (highlightReview && (entry.status === 'draft' || entry.source === 'gemini')) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFFFF3CD' }, // soft amber
            };
          }
        }

        currentRow++;
      }
    }

    const endDataRow = currentRow - 1;

    // 5. Total Row
    if (includeTotals) {
      const totalRow = sheet.getRow(currentRow);
      totalRow.getCell(1).value = 'Tổng cộng';
      totalRow.getCell(2).value = '';
      totalRow.getCell(3).value = '';
      totalRow.font = { name: 'Times New Roman', size: 11, bold: true };

      const totalCell = totalRow.getCell(4);
      totalCell.value = {
        formula: `SUM(D${startDataRow}:D${endDataRow})`,
        result: monthEntries.reduce((sum, e) => sum + (e.amount || 0), 0),
      };
      totalCell.numFmt = '#,##0';
      totalCell.font = { name: 'Times New Roman', size: 11, bold: true };
      totalCell.alignment = { horizontal: 'right' };

      for (let c = 1; c <= 4; c++) {
        totalRow.getCell(c).border = DOUBLE_BOTTOM_BORDER;
      }
      currentRow++;
    }

    // 6. Footer Signature
    currentRow += 2;
    const now = new Date();
    const footerDateRow = sheet.getRow(currentRow);
    footerDateRow.getCell(3).value = '';
    footerDateRow.getCell(4).value = `Ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}`;
    footerDateRow.getCell(4).font = { name: 'Times New Roman', size: 11, italic: true };
    footerDateRow.getCell(4).alignment = { horizontal: 'center' };
    currentRow++;

    const footerTitleRow = sheet.getRow(currentRow);
    footerTitleRow.getCell(4).value = 'NGƯỜI ĐẠI DIỆN HỘ KINH DOANH/CÁ NHÂN KINH DOANH';
    footerTitleRow.getCell(4).font = { name: 'Times New Roman', size: 11, bold: true };
    footerTitleRow.getCell(4).alignment = { horizontal: 'center' };
    currentRow++;

    const footerSignRow = sheet.getRow(currentRow);
    footerSignRow.getCell(4).value = '(Ký, ghi rõ họ tên)';
    footerSignRow.getCell(4).font = { name: 'Times New Roman', size: 10, italic: true };
    footerSignRow.getCell(4).alignment = { horizontal: 'center' };
  }

  return workbook;
}

/**
 * Triggers client-side browser download for an ExcelJS Workbook
 */
export async function downloadWorkbook(workbook: ExcelJS.Workbook, filename: string): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

/**
 * Returns summary preview stats and sample rows for the export modal
 */
export function getExportPreview(
  entries: BookEntry[],
  options: ExportOptions = {},
  templateType: 'S1a' | 'S2a' = 'S1a'
): {
  filteredEntries: BookEntry[];
  totalAmount: number;
  totalTransactions: number;
  datesCount: number;
  monthsCount: number;
} {
  const includeDrafts = !!options.includeDrafts;

  let filtered = entries.filter((e) => {
    if (!includeDrafts && e.status !== 'confirmed') return false;
    return e.transactionType === 'Doanh thu';
  });

  if (options.startDate) {
    filtered = filtered.filter((e) => (e.transactionDate || '').slice(0, 10) >= options.startDate!);
  }
  if (options.endDate) {
    filtered = filtered.filter((e) => (e.transactionDate || '').slice(0, 10) <= options.endDate!);
  }

  const totalAmount = filtered.reduce((sum, e) => sum + (e.amount || 0), 0);
  const dates = new Set(filtered.map((e) => (e.transactionDate || '').slice(0, 10)).filter(Boolean));
  const months = new Set(filtered.map((e) => (e.transactionDate || '').slice(0, 7)).filter(Boolean));

  return {
    filteredEntries: filtered,
    totalAmount,
    totalTransactions: filtered.length,
    datesCount: dates.size,
    monthsCount: months.size,
  };
}
