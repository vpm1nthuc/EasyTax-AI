import * as XLSX from 'xlsx';
import { TemplateColumnDef, WorkbookLayoutDefinition } from '../types/templateLibrary';

export interface ParsedTemplateStructure {
  sheetNames: string[];
  activeSheetName: string;
  gridRows: Array<Array<{
    cellRef: string;
    value: string;
    isBold?: boolean;
    isItalic?: boolean;
    align?: string;
  }>>;
  columnWidths: number[];
  detectedPlaceholders: Array<{
    cellRef: string;
    placeholder: string;
    suggestedField: string;
  }>;
  suggestedHeaderRow: number;
  suggestedDataStartRow: number;
  suggestedColumns: TemplateColumnDef[];
  suggestedTotalRow: number | null;
}

/**
 * Safely parses an uploaded XLSX reference file for the Template Manager.
 * Does NOT execute any formulas, external links, or macros.
 */
export function parseXlsxTemplateReference(buffer: ArrayBuffer | Uint8Array): ParsedTemplateStructure {
  const wb = XLSX.read(buffer, {
    type: 'array',
    cellFormula: false,
    cellHTML: false,
    cellNF: true,
  });

  const sheetNames = wb.SheetNames || ['Sheet1'];
  const firstSheetName = sheetNames[0] || 'Sheet1';
  const ws = wb.Sheets[firstSheetName];

  if (!ws) {
    throw new Error('Không thể đọc trang tính từ tệp Excel mẫu.');
  }

  // Convert to AOA of strings/numbers safely
  const rawAoa: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });

  const gridRows: ParsedTemplateStructure['gridRows'] = [];
  const detectedPlaceholders: ParsedTemplateStructure['detectedPlaceholders'] = [];

  let suggestedHeaderRow = 9;
  let suggestedDataStartRow = 11;
  let suggestedTotalRow: number | null = null;
  const suggestedColumns: TemplateColumnDef[] = [];

  const maxRows = Math.min(rawAoa.length, 30);
  let maxCols = 1;

  for (let r = 0; r < maxRows; r++) {
    const row = rawAoa[r] || [];
    const rowCells: ParsedTemplateStructure['gridRows'][0] = [];
    maxCols = Math.max(maxCols, row.length);

    for (let c = 0; c < row.length; c++) {
      const colLetter = String.fromCharCode(65 + c);
      const cellRef = `${colLetter}${r + 1}`;
      const valStr = String(row[c] || '').trim();

      rowCells.push({
        cellRef,
        value: valStr,
      });

      // Detect standard Vietnamese placeholders or labels
      const lower = valStr.toLowerCase();
      if (lower.includes('{ten_ho') || lower.includes('hộ kinh doanh') || lower.includes('hộ, cá nhân')) {
        detectedPlaceholders.push({ cellRef, placeholder: valStr, suggestedField: 'businessName' });
      } else if (lower.includes('{mst') || lower.includes('mã số thuế') || lower.includes('taxcode')) {
        detectedPlaceholders.push({ cellRef, placeholder: valStr, suggestedField: 'taxCode' });
      } else if (lower.includes('{dia_chi') || lower.includes('địa chỉ') || lower.includes('address')) {
        detectedPlaceholders.push({ cellRef, placeholder: valStr, suggestedField: 'address' });
      } else if (lower.includes('{dia_diem') || lower.includes('địa điểm')) {
        detectedPlaceholders.push({ cellRef, placeholder: valStr, suggestedField: 'businessLocation' });
      } else if (lower.includes('{ky_') || lower.includes('kỳ kê khai') || lower.includes('kỳ khai báo')) {
        detectedPlaceholders.push({ cellRef, placeholder: valStr, suggestedField: 'reportingPeriod' });
      }

      // Check if table header
      if (
        (lower.includes('ngày') || lower.includes('số hiệu') || lower.includes('diễn giải') || lower.includes('số tiền')) &&
        suggestedColumns.length === 0 &&
        r >= 5 && r <= 12
      ) {
        suggestedHeaderRow = r + 1;
      }

      // Check if total row
      if (lower.includes('tổng cộng') || lower === 'cộng') {
        suggestedTotalRow = r + 1;
      }
    }
    gridRows.push(rowCells);
  }

  // Generate suggested columns from suggestedHeaderRow
  if (suggestedHeaderRow > 0 && suggestedHeaderRow <= rawAoa.length) {
    const hRow = rawAoa[suggestedHeaderRow - 1] || [];
    suggestedDataStartRow = suggestedHeaderRow + 2;

    hRow.forEach((colVal: any, cIdx: number) => {
      const title = String(colVal || '').trim();
      if (!title) return;
      const lower = title.toLowerCase();

      let key = `col_${cIdx + 1}`;
      let align: 'left' | 'center' | 'right' = 'left';
      let isCurrency = false;
      let isDate = false;

      if (lower.includes('ngày') || lower.includes('tháng')) {
        key = 'transactionDate';
        align = 'center';
        isDate = true;
      } else if (lower.includes('số hiệu') || lower.includes('chứng từ')) {
        key = 'documentNumber';
        align = 'center';
      } else if (lower.includes('tiền') || lower.includes('doanh thu') || lower.includes('giá trị')) {
        key = 'amount';
        align = 'right';
        isCurrency = true;
      } else if (lower.includes('diễn giải') || lower.includes('nội dung') || lower.includes('giao dịch')) {
        key = 'description';
        align = 'left';
      }

      suggestedColumns.push({
        key,
        label: title,
        codeLabel: String.fromCharCode(65 + cIdx),
        width: isCurrency ? 22 : isDate ? 16 : key === 'description' ? 42 : 18,
        align,
        isCurrency,
        isDate,
        numFmt: isCurrency ? '#,##0' : undefined,
      });
    });
  }

  // Column widths defaults
  const columnWidths = Array.from({ length: maxCols }, () => 20);

  return {
    sheetNames,
    activeSheetName: firstSheetName,
    gridRows,
    columnWidths,
    detectedPlaceholders,
    suggestedHeaderRow,
    suggestedDataStartRow,
    suggestedColumns: suggestedColumns.length > 0 ? suggestedColumns : [
      { key: 'transactionDate', label: 'Ngày, tháng', codeLabel: 'A', width: 16, align: 'center', isDate: true },
      { key: 'description', label: 'Diễn giải', codeLabel: 'B', width: 44, align: 'left' },
      { key: 'amount', label: 'Số tiền', codeLabel: '1', width: 22, align: 'right', isCurrency: true, numFmt: '#,##0' },
    ],
    suggestedTotalRow,
  };
}
