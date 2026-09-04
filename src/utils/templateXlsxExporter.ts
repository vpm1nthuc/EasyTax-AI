import ExcelJS from 'exceljs';
import { BookEntry } from '../types';
import { AccountingTemplateDefinition } from '../types/templateLibrary';

export interface TemplateBusinessExportInfo {
  businessName: string;
  taxCode: string;
  address: string;
  businessLocation: string;
  reportingPeriod?: string; // e.g. "Tháng 02/2026" or "Quý 1/2026"
  creationDate?: string; // e.g. "2026-02-28" or Vietnamese string
  representativeName?: string;
  legalLabel?: string;
  legalSubtitle?: string;
}

export interface TemplateExportOptions {
  includeDrafts?: boolean;
  includeTotals?: boolean;
  includeZeroDays?: boolean;
  startDate?: string;
  endDate?: string;
}

export interface TemplateExportPreview {
  totalTransactions: number;
  totalAmount: number;
  groupCount: number;
  groupType: string;
  filteredEntries: BookEntry[];
  validationErrors: string[];
}

/**
 * Sanitizes Excel sheet names to comply with Excel limits:
 * - Max 31 characters
 * - No invalid characters: \ / ? * [ ] :
 */
export function sanitizeSheetName(name: string): string {
  if (!name) return 'Trang1';
  let safe = name.replace(/[\\/?*[\]:]/g, '-').trim();
  if (safe.length > 31) {
    safe = safe.substring(0, 31);
  }
  return safe || 'Trang1';
}

/**
 * Converts ISO date 'YYYY-MM-DD' to safe sheet name 'dd-MM' (e.g. 28-02)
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
 * Converts month identifier to safe sheet name 'THANG M' (e.g. THANG 2)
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

export function formatVietnameseDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    const [year, month, day] = parts;
    return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
  }
  return isoDate;
}

export function formatVietnameseDateLong(isoDate: string): string {
  if (!isoDate) return 'Ngày ... tháng ... năm ...';
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    const [year, month, day] = parts;
    return `Ngày ${parseInt(day, 10)} tháng ${parseInt(month, 10)} năm ${year}`;
  }
  return `Ngày ... tháng ... năm ...`;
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
 * Deterministically filters entries for export
 */
export function filterEntriesForTemplate(
  entries: BookEntry[],
  options: TemplateExportOptions
): BookEntry[] {
  let list = entries.filter((e) => {
    // Only revenue/sales entries for revenue books (or all if general)
    if (e.transactionType && e.transactionType !== 'Doanh thu') {
      return false;
    }
    // Draft filter: exclude drafts unless explicitly allowed
    if (!options.includeDrafts && e.status === 'draft') {
      return false;
    }
    // Date range filter
    if (options.startDate && e.transactionDate < options.startDate) {
      return false;
    }
    if (options.endDate && e.transactionDate > options.endDate) {
      return false;
    }
    return true;
  });

  return list.sort((a, b) => a.transactionDate.localeCompare(b.transactionDate));
}

/**
 * Computes deterministic export preview
 */
export function getTemplateExportPreview(
  template: AccountingTemplateDefinition,
  entries: BookEntry[],
  options: TemplateExportOptions
): TemplateExportPreview {
  const filtered = filterEntriesForTemplate(entries, options);
  const totalAmount = filtered.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const validationErrors: string[] = [];

  if (!template.isConfigured || template.reviewStatus !== 'reviewed' || !template.isActive) {
    validationErrors.push('Mẫu sổ này chưa được cấu hình hoặc chưa được rà soát nguồn pháp lý.');
  }

  // Count groups based on grouping rule
  const dateSet = new Set<string>();
  const monthSet = new Set<string>();
  filtered.forEach((e) => {
    if (e.transactionDate) {
      dateSet.add(e.transactionDate);
      monthSet.add(e.transactionDate.slice(0, 7));
    }
  });

  let groupCount = 1;
  let groupType = 'Trang tính';
  if (template.worksheetGroupingRule === 'daily') {
    groupCount = dateSet.size;
    groupType = 'ngày phát sinh';
  } else if (template.worksheetGroupingRule === 'monthly') {
    groupCount = monthSet.size;
    groupType = 'tháng';
  } else if (template.worksheetGroupingRule === 'quarterly') {
    groupCount = Math.ceil(monthSet.size / 3);
    groupType = 'quý';
  }

  return {
    totalTransactions: filtered.length,
    totalAmount,
    groupCount,
    groupType,
    filteredEntries: filtered,
    validationErrors,
  };
}

/**
 * Builds an ExcelJS Workbook driven by an AccountingTemplateDefinition.
 */
export function buildWorkbookFromTemplate(
  template: AccountingTemplateDefinition,
  entries: BookEntry[],
  businessInfo: TemplateBusinessExportInfo,
  options: TemplateExportOptions = {}
): ExcelJS.Workbook {
  if (!template.isConfigured || template.reviewStatus !== 'reviewed' || !template.isActive) {
    throw new Error('Mẫu sổ này chưa được cấu hình hoặc chưa được rà soát nguồn pháp lý.');
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KêDễ AI';
  workbook.created = new Date();

  const filteredEntries = filterEntriesForTemplate(entries, options);

  // Group entries according to template.worksheetGroupingRule
  if (template.worksheetGroupingRule === 'daily') {
    buildDailyWorkbookSheets(workbook, template, filteredEntries, businessInfo, options);
  } else if (template.worksheetGroupingRule === 'monthly') {
    buildMonthlyWorkbookSheets(workbook, template, filteredEntries, businessInfo, options);
  } else {
    // Default single sheet (none / yearly / custom)
    buildSingleWorkbookSheet(workbook, template, filteredEntries, businessInfo, options);
  }

  return workbook;
}

/**
 * Helper: Adds standard template header and layout to a worksheet
 */
function applyTemplateHeader(
  ws: ExcelJS.Worksheet,
  template: AccountingTemplateDefinition,
  businessInfo: TemplateBusinessExportInfo,
  periodDisplay: string
) {
  const fontFam = template.fontStyleDefinition.fontFamily || 'Times New Roman';
  const layout = template.workbookLayoutDefinition;
  const header = layout.headerRows;

  // 1. Business Info
  const busName = businessInfo.businessName || 'Hộ kinh doanh';
  const taxCode = businessInfo.taxCode || '0000000000';
  const address = businessInfo.address || 'Việt Nam';
  const location = businessInfo.businessLocation || address;
  const legalLabel = businessInfo.legalLabel || template.templateCode;
  const legalSubtitle = businessInfo.legalSubtitle || template.legalReferenceTitle;

  // Left header: Business details (Row 1-3)
  ws.getCell('A1').value = `HỘ, CÁ NHÂN KINH DOANH: ${busName.toUpperCase()}`;
  ws.getCell('A1').font = { name: fontFam, size: 11, bold: true };

  ws.getCell('A2').value = `Địa chỉ: ${address}`;
  ws.getCell('A2').font = { name: fontFam, size: 11, italic: true };

  ws.getCell('A3').value = `Mã số thuế: ${taxCode}`;
  ws.getCell('A3').font = { name: fontFam, size: 11, bold: true };

  // Right header: Legal reference (Columns C/D/E Row 1-2)
  const rightCol = template.workbookLayoutDefinition.tableLayout.columns.length >= 4 ? 'D' : 'C';
  ws.getCell(`${rightCol}1`).value = legalLabel;
  ws.getCell(`${rightCol}1`).font = { name: fontFam, size: template.fontStyleDefinition.headerFontSize || 13, bold: true };
  ws.getCell(`${rightCol}1`).alignment = { horizontal: 'right', vertical: 'middle' };

  ws.getCell(`${rightCol}2`).value = legalSubtitle;
  ws.getCell(`${rightCol}2`).font = { name: fontFam, size: 10, italic: true };
  ws.getCell(`${rightCol}2`).alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };

  // Center Main Title (Row 5 or 6)
  const titleRow = 5;
  const numCols = Math.max(3, template.workbookLayoutDefinition.tableLayout.columns.length);
  const endColLetter = String.fromCharCode(64 + numCols);

  ws.mergeCells(`A${titleRow}:${endColLetter}${titleRow}`);
  const titleCell = ws.getCell(`A${titleRow}`);
  titleCell.value = (header.bookTitleText || template.templateName).toUpperCase();
  titleCell.font = { name: fontFam, size: template.fontStyleDefinition.titleFontSize || 14, bold: true };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(titleRow).height = 24;

  // Business location subtitle (Row 6)
  const locRow = 6;
  ws.mergeCells(`A${locRow}:${endColLetter}${locRow}`);
  const locCell = ws.getCell(`A${locRow}`);
  locCell.value = `Địa điểm kinh doanh: ${location}`;
  locCell.font = { name: fontFam, size: 11, italic: true };
  locCell.alignment = { horizontal: 'center', vertical: 'middle' };

  // Reporting period subtitle (Row 7)
  const periodRow = 7;
  ws.mergeCells(`A${periodRow}:${endColLetter}${periodRow}`);
  const perCell = ws.getCell(`A${periodRow}`);
  perCell.value = `Kỳ kê khai: ${periodDisplay || businessInfo.reportingPeriod || 'Năm 2026'}`;
  perCell.font = { name: fontFam, size: 11, bold: true };
  perCell.alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getRow(8).height = 10; // spacer
}

/**
 * Builds Daily Workbook Sheets (S1a style)
 */
function buildDailyWorkbookSheets(
  workbook: ExcelJS.Workbook,
  template: AccountingTemplateDefinition,
  entries: BookEntry[],
  businessInfo: TemplateBusinessExportInfo,
  options: TemplateExportOptions
) {
  const fontFam = template.fontStyleDefinition.fontFamily || 'Times New Roman';
  const tableDef = template.workbookLayoutDefinition.tableLayout;

  // Group entries by date
  const entriesByDate = new Map<string, BookEntry[]>();
  entries.forEach((e) => {
    const d = e.transactionDate ? e.transactionDate.slice(0, 10) : '2026-01-01';
    if (!entriesByDate.has(d)) entriesByDate.set(d, []);
    entriesByDate.get(d)!.push(e);
  });

  const sortedDates = Array.from(entriesByDate.keys()).sort();
  if (sortedDates.length === 0) {
    sortedDates.push(new Date().toISOString().slice(0, 10));
    entriesByDate.set(sortedDates[0], []);
  }

  // Generate 1 sheet per date
  sortedDates.forEach((dateStr) => {
    const sheetName = getSafeDaySheetName(dateStr);
    const ws = workbook.addWorksheet(sheetName, {
      pageSetup: { paperSize: 9, orientation: 'portrait' },
    });

    const dayEntries = entriesByDate.get(dateStr) || [];
    const dateFormatted = formatVietnameseDate(dateStr);

    // Apply column widths
    ws.columns = tableDef.columns.map((c) => ({ width: c.width || 20 }));

    // Apply header
    applyTemplateHeader(ws, template, businessInfo, `Ngày ${dateFormatted}`);

    // Table headers (Row 9)
    const headerRowIdx = 9;
    const hRow = ws.getRow(headerRowIdx);
    hRow.height = 24;
    tableDef.columns.forEach((col, cIdx) => {
      const cell = hRow.getCell(cIdx + 1);
      cell.value = col.label;
      cell.font = { name: fontFam, size: template.fontStyleDefinition.headerFontSize || 13, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = THIN_BORDER;
    });

    // Code row (Row 10) e.g. A, B, 1
    const codeRowIdx = 10;
    const cRow = ws.getRow(codeRowIdx);
    cRow.height = 18;
    tableDef.columns.forEach((col, cIdx) => {
      const cell = cRow.getCell(cIdx + 1);
      cell.value = col.codeLabel || String.fromCharCode(65 + cIdx);
      cell.font = { name: fontFam, size: template.fontStyleDefinition.codeFontSize || 11, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = THIN_BORDER;
    });

    // Populate data rows (starting at Row 11)
    let currentRowIdx = 11;
    let runningSum = 0;

    dayEntries.forEach((entry) => {
      const row = ws.getRow(currentRowIdx);
      row.height = 20;

      const isDraft = entry.status === 'draft';
      const draftBadge = isDraft ? ' [BẢN NHÁP]' : '';

      tableDef.columns.forEach((col, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.font = {
          name: fontFam,
          size: template.fontStyleDefinition.bodyFontSize || 13,
          italic: isDraft,
          color: isDraft ? { argb: 'FF8A6D3B' } : undefined,
        };
        cell.border = THIN_BORDER;

        if (col.key === 'transactionDate') {
          cell.value = formatVietnameseDate(entry.transactionDate);
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else if (col.key === 'amount') {
          const numVal = Math.round(Number(entry.amount) || 0);
          cell.value = numVal;
          cell.numFmt = '#,##0';
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
          runningSum += numVal;
        } else if (col.key === 'documentNumber') {
          cell.value = entry.documentNumber || '';
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else {
          // Description / details
          const desc = `${entry.description || ''}${entry.paymentMethod ? ` (${entry.paymentMethod})` : ''}${draftBadge}`;
          cell.value = desc.trim();
          cell.alignment = { horizontal: 'left', vertical: 'middle' };
        }
      });

      currentRowIdx++;
    });

    // Fallback if no entries for the day
    if (dayEntries.length === 0) {
      const emptyRow = ws.getRow(currentRowIdx);
      emptyRow.height = 20;
      tableDef.columns.forEach((col, cIdx) => {
        const cell = emptyRow.getCell(cIdx + 1);
        cell.font = { name: fontFam, size: 12, italic: true };
        cell.border = THIN_BORDER;
        if (cIdx === 0) cell.value = dateFormatted;
        else if (cIdx === 1) cell.value = 'Không có phát sinh';
        else cell.value = 0;
      });
      currentRowIdx++;
    }

    // Total Row
    if (tableDef.hasTotalRow) {
      const totRow = ws.getRow(currentRowIdx);
      totRow.height = 22;

      tableDef.columns.forEach((col, cIdx) => {
        const cell = totRow.getCell(cIdx + 1);
        cell.font = { name: fontFam, size: 13, bold: true };
        cell.border = DOUBLE_BOTTOM_BORDER;

        if (cIdx === 0) {
          // Empty or merged label
          cell.value = '';
        } else if (cIdx === 1) {
          cell.value = tableDef.totalRowLabel || 'Tổng cộng';
          cell.alignment = { horizontal: 'left', vertical: 'middle' };
        } else if (col.key === 'amount') {
          // Deterministic Excel Formula
          const startRow = 11;
          const endRow = currentRowIdx - 1;
          const colLetter = String.fromCharCode(65 + cIdx);
          cell.value = {
            formula: `SUM(${colLetter}${startRow}:${colLetter}${endRow})`,
            result: runningSum,
          };
          cell.numFmt = '#,##0';
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
        }
      });

      currentRowIdx++;
    }

    // Footer signature area
    appendTemplateFooter(ws, template, businessInfo, currentRowIdx, dateStr);
  });

  // Also add monthly summary worksheets (e.g. TONG THANG 2)
  buildMonthlySummarySheets(workbook, template, entries, businessInfo);
}

/**
 * Builds Monthly Workbook Sheets (S2a / S1-HKD style)
 */
function buildMonthlyWorkbookSheets(
  workbook: ExcelJS.Workbook,
  template: AccountingTemplateDefinition,
  entries: BookEntry[],
  businessInfo: TemplateBusinessExportInfo,
  options: TemplateExportOptions
) {
  const fontFam = template.fontStyleDefinition.fontFamily || 'Times New Roman';
  const tableDef = template.workbookLayoutDefinition.tableLayout;

  // Group by month YYYY-MM
  const entriesByMonth = new Map<string, BookEntry[]>();
  entries.forEach((e) => {
    const m = e.transactionDate ? e.transactionDate.slice(0, 7) : '2026-01';
    if (!entriesByMonth.has(m)) entriesByMonth.set(m, []);
    entriesByMonth.get(m)!.push(e);
  });

  const sortedMonths = Array.from(entriesByMonth.keys()).sort();
  if (sortedMonths.length === 0) {
    sortedMonths.push(new Date().toISOString().slice(0, 7));
    entriesByMonth.set(sortedMonths[0], []);
  }

  sortedMonths.forEach((monthKey) => {
    const sheetName = getSafeMonthSheetName(monthKey);
    const ws = workbook.addWorksheet(sheetName, {
      pageSetup: { paperSize: 9, orientation: 'portrait' },
    });

    const monthEntries = entriesByMonth.get(monthKey) || [];
    const monthNum = parseInt(monthKey.split('-')[1], 10) || 1;
    const yearNum = monthKey.split('-')[0] || '2026';

    ws.columns = tableDef.columns.map((c) => ({ width: c.width || 20 }));

    // Apply header
    applyTemplateHeader(ws, template, businessInfo, `Tháng ${monthNum.toString().padStart(2, '0')}/${yearNum}`);

    // Table headers (multi-tier if S2a has subheader)
    const headerRowIdx = 9;
    const hRow = ws.getRow(headerRowIdx);
    hRow.height = 22;

    if (tableDef.columns.some((c) => c.key === 'documentNumber')) {
      // Check if 2-tier header: "Chứng từ" across col A and B
      ws.mergeCells(`A${headerRowIdx}:B${headerRowIdx}`);
      const docHeader = ws.getCell(`A${headerRowIdx}`);
      docHeader.value = 'Chứng từ';
      docHeader.font = { name: fontFam, size: 13, bold: true };
      docHeader.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getCell(`A${headerRowIdx}`).border = THIN_BORDER;
      ws.getCell(`B${headerRowIdx}`).border = THIN_BORDER;

      ws.mergeCells(`C${headerRowIdx}:C${headerRowIdx + 1}`);
      const descHeader = ws.getCell(`C${headerRowIdx}`);
      descHeader.value = 'Diễn giải';
      descHeader.font = { name: fontFam, size: 13, bold: true };
      descHeader.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getCell(`C${headerRowIdx}`).border = THIN_BORDER;
      ws.getCell(`C${headerRowIdx + 1}`).border = THIN_BORDER;

      ws.mergeCells(`D${headerRowIdx}:D${headerRowIdx + 1}`);
      const amtHeader = ws.getCell(`D${headerRowIdx}`);
      amtHeader.value = 'Số tiền';
      amtHeader.font = { name: fontFam, size: 13, bold: true };
      amtHeader.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getCell(`D${headerRowIdx}`).border = THIN_BORDER;
      ws.getCell(`D${headerRowIdx + 1}`).border = THIN_BORDER;

      // Sub-header (Row 10)
      const subRow = ws.getRow(headerRowIdx + 1);
      subRow.height = 20;
      subRow.getCell(1).value = 'Số hiệu';
      subRow.getCell(1).font = { name: fontFam, size: 12, bold: true };
      subRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      subRow.getCell(1).border = THIN_BORDER;

      subRow.getCell(2).value = 'Ngày, tháng';
      subRow.getCell(2).font = { name: fontFam, size: 12, bold: true };
      subRow.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
      subRow.getCell(2).border = THIN_BORDER;

      // Code Row (Row 11)
      const codeRow = ws.getRow(headerRowIdx + 2);
      codeRow.height = 18;
      ['A', 'B', 'C', '1'].forEach((code, idx) => {
        const cell = codeRow.getCell(idx + 1);
        cell.value = code;
        cell.font = { name: fontFam, size: 11, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = THIN_BORDER;
      });

      // Data starts at Row 12
      let currentRowIdx = 12;
      let runningSum = 0;

      monthEntries.forEach((entry) => {
        const row = ws.getRow(currentRowIdx);
        row.height = 20;
        const isDraft = entry.status === 'draft';
        const draftBadge = isDraft ? ' [BẢN NHÁP]' : '';

        const c1 = row.getCell(1);
        c1.value = entry.documentNumber || '';
        c1.alignment = { horizontal: 'center', vertical: 'middle' };
        c1.font = { name: fontFam, size: 13, italic: isDraft };
        c1.border = THIN_BORDER;

        const c2 = row.getCell(2);
        c2.value = formatVietnameseDate(entry.transactionDate);
        c2.alignment = { horizontal: 'center', vertical: 'middle' };
        c2.font = { name: fontFam, size: 13, italic: isDraft };
        c2.border = THIN_BORDER;

        const c3 = row.getCell(3);
        c3.value = `${entry.description || ''}${entry.paymentMethod ? ` (${entry.paymentMethod})` : ''}${draftBadge}`.trim();
        c3.alignment = { horizontal: 'left', vertical: 'middle' };
        c3.font = { name: fontFam, size: 13, italic: isDraft };
        c3.border = THIN_BORDER;

        const numVal = Math.round(Number(entry.amount) || 0);
        const c4 = row.getCell(4);
        c4.value = numVal;
        c4.numFmt = '#,##0';
        c4.alignment = { horizontal: 'right', vertical: 'middle' };
        c4.font = { name: fontFam, size: 13, italic: isDraft };
        c4.border = THIN_BORDER;

        runningSum += numVal;
        currentRowIdx++;
      });

      // Total Row
      if (tableDef.hasTotalRow) {
        const totRow = ws.getRow(currentRowIdx);
        totRow.height = 22;

        totRow.getCell(1).border = DOUBLE_BOTTOM_BORDER;
        totRow.getCell(2).border = DOUBLE_BOTTOM_BORDER;

        const labelCell = totRow.getCell(3);
        labelCell.value = tableDef.totalRowLabel || 'Tổng cộng (3)';
        labelCell.font = { name: fontFam, size: 13, bold: true };
        labelCell.alignment = { horizontal: 'left', vertical: 'middle' };
        labelCell.border = DOUBLE_BOTTOM_BORDER;

        const sumCell = totRow.getCell(4);
        const startRow = 12;
        const endRow = Math.max(12, currentRowIdx - 1);
        sumCell.value = {
          formula: `SUM(D${startRow}:D${endRow})`,
          result: runningSum,
        };
        sumCell.numFmt = '#,##0';
        sumCell.font = { name: fontFam, size: 13, bold: true };
        sumCell.alignment = { horizontal: 'right', vertical: 'middle' };
        sumCell.border = DOUBLE_BOTTOM_BORDER;

        currentRowIdx++;
      }

      appendTemplateFooter(ws, template, businessInfo, currentRowIdx, `${monthKey}-28`);
    } else {
      // Single-tier header fallback
      let currentRowIdx = 11;
      let runningSum = 0;
      // standard single tier data
      monthEntries.forEach((entry) => {
        const row = ws.getRow(currentRowIdx);
        row.height = 20;
        tableDef.columns.forEach((col, cIdx) => {
          const cell = row.getCell(cIdx + 1);
          cell.font = { name: fontFam, size: 13 };
          cell.border = THIN_BORDER;
          if (col.key === 'transactionDate') {
            cell.value = formatVietnameseDate(entry.transactionDate);
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
          } else if (col.key === 'amount') {
            const numVal = Math.round(Number(entry.amount) || 0);
            cell.value = numVal;
            cell.numFmt = '#,##0';
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
            runningSum += numVal;
          } else {
            cell.value = entry.description || '';
            cell.alignment = { horizontal: 'left', vertical: 'middle' };
          }
        });
        currentRowIdx++;
      });

      appendTemplateFooter(ws, template, businessInfo, currentRowIdx, `${monthKey}-28`);
    }
  });
}

/**
 * Builds Single Sheet (none / yearly / custom)
 */
function buildSingleWorkbookSheet(
  workbook: ExcelJS.Workbook,
  template: AccountingTemplateDefinition,
  entries: BookEntry[],
  businessInfo: TemplateBusinessExportInfo,
  options: TemplateExportOptions
) {
  const fontFam = template.fontStyleDefinition.fontFamily || 'Times New Roman';
  const tableDef = template.workbookLayoutDefinition.tableLayout;

  const ws = workbook.addWorksheet('SO_KETOAN', {
    pageSetup: { paperSize: 9, orientation: 'portrait' },
  });

  ws.columns = tableDef.columns.map((c) => ({ width: c.width || 20 }));
  applyTemplateHeader(ws, template, businessInfo, businessInfo.reportingPeriod || 'Năm 2026');

  // Header row
  const headerRowIdx = 9;
  const hRow = ws.getRow(headerRowIdx);
  hRow.height = 22;
  tableDef.columns.forEach((col, cIdx) => {
    const cell = hRow.getCell(cIdx + 1);
    cell.value = col.label;
    cell.font = { name: fontFam, size: 13, bold: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_BORDER;
  });

  // Code row
  const codeRowIdx = 10;
  const cRow = ws.getRow(codeRowIdx);
  cRow.height = 18;
  tableDef.columns.forEach((col, cIdx) => {
    const cell = cRow.getCell(cIdx + 1);
    cell.value = col.codeLabel || String.fromCharCode(65 + cIdx);
    cell.font = { name: fontFam, size: 11, bold: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_BORDER;
  });

  let currentRowIdx = 11;
  let runningSum = 0;

  entries.forEach((entry) => {
    const row = ws.getRow(currentRowIdx);
    row.height = 20;
    const isDraft = entry.status === 'draft';
    const draftBadge = isDraft ? ' [BẢN NHÁP]' : '';

    tableDef.columns.forEach((col, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.font = { name: fontFam, size: 13, italic: isDraft };
      cell.border = THIN_BORDER;

      if (col.key === 'transactionDate') {
        cell.value = formatVietnameseDate(entry.transactionDate);
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (col.key === 'amount') {
        const numVal = Math.round(Number(entry.amount) || 0);
        cell.value = numVal;
        cell.numFmt = '#,##0';
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        runningSum += numVal;
      } else if (col.key === 'documentNumber') {
        cell.value = entry.documentNumber || '';
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.value = `${entry.description || ''}${draftBadge}`.trim();
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
    });
    currentRowIdx++;
  });

  // Total
  if (tableDef.hasTotalRow) {
    const totRow = ws.getRow(currentRowIdx);
    totRow.height = 22;
    tableDef.columns.forEach((col, cIdx) => {
      const cell = totRow.getCell(cIdx + 1);
      cell.font = { name: fontFam, size: 13, bold: true };
      cell.border = DOUBLE_BOTTOM_BORDER;

      if (cIdx === 0) cell.value = '';
      else if (cIdx === 1) cell.value = tableDef.totalRowLabel || 'Tổng cộng';
      else if (col.key === 'amount') {
        const startRow = 11;
        const endRow = Math.max(11, currentRowIdx - 1);
        const colLetter = String.fromCharCode(65 + cIdx);
        cell.value = { formula: `SUM(${colLetter}${startRow}:${colLetter}${endRow})`, result: runningSum };
        cell.numFmt = '#,##0';
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });
    currentRowIdx++;
  }

  appendTemplateFooter(ws, template, businessInfo, currentRowIdx, new Date().toISOString().slice(0, 10));
}

/**
 * Appends monthly summary sheets for Daily template
 */
function buildMonthlySummarySheets(
  workbook: ExcelJS.Workbook,
  template: AccountingTemplateDefinition,
  entries: BookEntry[],
  businessInfo: TemplateBusinessExportInfo
) {
  const fontFam = template.fontStyleDefinition.fontFamily || 'Times New Roman';

  // Group by month
  const monthsMap = new Map<string, BookEntry[]>();
  entries.forEach((e) => {
    const m = e.transactionDate ? e.transactionDate.slice(0, 7) : '2026-01';
    if (!monthsMap.has(m)) monthsMap.set(m, []);
    monthsMap.get(m)!.push(e);
  });

  Array.from(monthsMap.keys()).sort().forEach((monthKey) => {
    const monthNum = parseInt(monthKey.split('-')[1], 10) || 1;
    const yearNum = monthKey.split('-')[0] || '2026';
    const sheetName = sanitizeSheetName(`TONG THANG ${monthNum}`);

    const ws = workbook.addWorksheet(sheetName, {
      pageSetup: { paperSize: 9, orientation: 'portrait' },
    });

    ws.columns = [{ width: 16 }, { width: 44 }, { width: 22 }];
    applyTemplateHeader(ws, template, businessInfo, `BẢNG TỔNG HỢP THÁNG ${monthNum.toString().padStart(2, '0')}/${yearNum}`);

    // Headers
    const hRow = ws.getRow(9);
    hRow.height = 22;
    ['Ngày tháng', 'Diễn giải tổng hợp', 'Số tiền (VND)'].forEach((lbl, idx) => {
      const cell = hRow.getCell(idx + 1);
      cell.value = lbl;
      cell.font = { name: fontFam, size: 13, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = THIN_BORDER;
    });

    // Group daily entries in this month
    const mEntries = monthsMap.get(monthKey) || [];
    const dailySums = new Map<string, number>();
    mEntries.forEach((e) => {
      const d = e.transactionDate.slice(0, 10);
      dailySums.set(d, (dailySums.get(d) || 0) + (Number(e.amount) || 0));
    });

    let currentRowIdx = 10;
    let grandTotal = 0;
    Array.from(dailySums.keys()).sort().forEach((dStr) => {
      const dayTotal = dailySums.get(dStr) || 0;
      grandTotal += dayTotal;

      const row = ws.getRow(currentRowIdx);
      row.height = 20;

      const c1 = row.getCell(1);
      c1.value = formatVietnameseDate(dStr);
      c1.font = { name: fontFam, size: 13 };
      c1.alignment = { horizontal: 'center', vertical: 'middle' };
      c1.border = THIN_BORDER;

      const c2 = row.getCell(2);
      c2.value = `Tổng doanh thu phát sinh ngày ${formatVietnameseDate(dStr)}`;
      c2.font = { name: fontFam, size: 13 };
      c2.border = THIN_BORDER;

      const c3 = row.getCell(3);
      c3.value = dayTotal;
      c3.font = { name: fontFam, size: 13 };
      c3.numFmt = '#,##0';
      c3.alignment = { horizontal: 'right', vertical: 'middle' };
      c3.border = THIN_BORDER;

      currentRowIdx++;
    });

    // Monthly summary total row
    const totRow = ws.getRow(currentRowIdx);
    totRow.height = 24;

    const t1 = totRow.getCell(1);
    t1.value = '';
    t1.border = DOUBLE_BOTTOM_BORDER;

    const t2 = totRow.getCell(2);
    t2.value = `TỔNG CỘNG THÁNG ${monthNum}`;
    t2.font = { name: fontFam, size: 13, bold: true };
    t2.border = DOUBLE_BOTTOM_BORDER;

    const t3 = totRow.getCell(3);
    const startRow = 10;
    const endRow = Math.max(10, currentRowIdx - 1);
    t3.value = { formula: `SUM(C${startRow}:C${endRow})`, result: grandTotal };
    t3.font = { name: fontFam, size: 13, bold: true };
    t3.numFmt = '#,##0';
    t3.alignment = { horizontal: 'right', vertical: 'middle' };
    t3.border = DOUBLE_BOTTOM_BORDER;

    currentRowIdx++;
    appendTemplateFooter(ws, template, businessInfo, currentRowIdx, `${monthKey}-28`);
  });
}

/**
 * Helper: Appends standard footer and signature blocks
 */
function appendTemplateFooter(
  ws: ExcelJS.Worksheet,
  template: AccountingTemplateDefinition,
  businessInfo: TemplateBusinessExportInfo,
  startRow: number,
  refDateStr: string
) {
  const fontFam = template.fontStyleDefinition.fontFamily || 'Times New Roman';
  const numCols = Math.max(3, template.workbookLayoutDefinition.tableLayout.columns.length);
  const signColLetter = String.fromCharCode(64 + numCols);

  const dateRowIdx = startRow + 2;
  const titleRowIdx = dateRowIdx + 1;
  const signRowIdx = titleRowIdx + 2;

  // Date line
  const dateCell = ws.getCell(`${signColLetter}${dateRowIdx}`);
  dateCell.value = formatVietnameseDateLong(refDateStr);
  dateCell.font = { name: fontFam, size: 12, italic: true };
  dateCell.alignment = { horizontal: 'center', vertical: 'middle' };

  // Representative title
  const titleCell = ws.getCell(`${signColLetter}${titleRowIdx}`);
  titleCell.value = 'NGƯỜI ĐẠI DIỆN HỘ KINH DOANH/\nCÁ NHÂN KINH DOANH';
  titleCell.font = { name: fontFam, size: 12, bold: true };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  ws.getRow(titleRowIdx).height = 30;

  // Sign notes
  const signCell = ws.getCell(`${signColLetter}${signRowIdx}`);
  signCell.value = '(Ký, ghi rõ họ tên, đóng dấu (nếu có))';
  signCell.font = { name: fontFam, size: 11, italic: true };
  signCell.alignment = { horizontal: 'center', vertical: 'middle' };

  // Representative name if provided
  if (businessInfo.representativeName) {
    const nameRowIdx = signRowIdx + 4;
    const nameCell = ws.getCell(`${signColLetter}${nameRowIdx}`);
    nameCell.value = businessInfo.representativeName;
    nameCell.font = { name: fontFam, size: 12, bold: true };
    nameCell.alignment = { horizontal: 'center', vertical: 'middle' };
  }
}

/**
 * Downloads the workbook as an XLSX file in the browser
 */
export async function downloadXlsxWorkbook(
  workbook: ExcelJS.Workbook,
  fileName: string
): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
