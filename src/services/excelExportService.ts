import type { Cell, Worksheet } from 'exceljs';
import { BookEntry, BusinessProfile, ExpenseCategory, ExportTemplate } from '../types';
import {
  ANNUAL_TAX_EXEMPTION_THRESHOLD,
  HOUSEHOLD_TAX_RATES,
  TAX_CATEGORY_IDS,
  calculateHouseholdTax,
  calculateIncomeMethodPit,
  defaultTaxCategory,
  summarizeYear,
} from '../utils/taxEngine';

/** Bố cục theo Thông tư 152/2025/TT-BTC, Công báo số 51 ngày 23/01/2026, trang 79 đến 84. */
export const LEDGER_TEMPLATES: ExportTemplate[] = [
  {
    code: 'S2a-HKD',
    name: 'Sổ doanh thu bán hàng hóa, dịch vụ',
    applicableScenario:
      'Hộ nộp thuế GTGT và TNCN theo tỷ lệ % trên doanh thu. Chia theo nhóm ngành nghề, có dòng thuế.',
  },
  {
    code: 'S1a-HKD',
    name: 'Sổ doanh thu bán hàng hóa, dịch vụ',
    applicableScenario: 'Hộ không phải nộp thuế GTGT và TNCN (doanh thu năm từ 1 tỷ đồng trở xuống).',
  },
  {
    code: 'S2c-HKD',
    name: 'Sổ chi tiết doanh thu, chi phí',
    applicableScenario: 'Hộ nộp thuế TNCN trên thu nhập. Chi phí chia theo sáu nhóm của Thông tư.',
  },
];

export const EXPENSE_CATEGORIES: Array<{ id: ExpenseCategory; label: string; formText: string }> = [
  {
    id: 'materials',
    label: 'Nguyên liệu, vật liệu, hàng hóa',
    formText:
      'a) Chi phí nguyên liệu, vật liệu, nhiên liệu, năng lượng, hàng hóa sử dụng vào sản xuất, kinh doanh',
  },
  {
    id: 'labour',
    label: 'Tiền lương, tiền công, bảo hiểm',
    formText: 'b) Chi phí tiền lương, tiền công, các khoản phụ cấp, bảo hiểm bắt buộc',
  },
  {
    id: 'depreciation',
    label: 'Khấu hao tài sản cố định',
    formText: 'c) Chi phí khấu hao tài sản cố định phục vụ sản xuất, kinh doanh',
  },
  {
    id: 'services',
    label: 'Dịch vụ mua ngoài (điện, nước, thuê, sửa chữa)',
    formText:
      'd) Chi phí dịch vụ mua ngoài như điện, nước, điện thoại, internet, vận chuyển, thuê tài sản, sửa chữa, bảo dưỡng',
  },
  {
    id: 'interest',
    label: 'Lãi tiền vay',
    formText: 'đ) Chi phí trả lãi tiền vay vốn sản xuất, kinh doanh',
  },
  {
    id: 'other',
    label: 'Chi phí khác',
    formText: 'e) Các khoản chi khác phục vụ trực tiếp hoạt động sản xuất, kinh doanh',
  },
];

export interface ExportOptions {
  year: number;
  /** Bỏ trống để xuất cả năm. */
  quarter?: 1 | 2 | 3 | 4;
  includeDrafts?: boolean;
}

export function formatDateVN(iso: string): string {
  const parts = (iso || '').split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso || '';
}

function periodLabel({ year, quarter }: ExportOptions): string {
  return quarter ? `Quý ${quarter} năm ${year}` : `Năm ${year}`;
}

export function entriesInPeriod(entries: BookEntry[], options: ExportOptions): BookEntry[] {
  return entries
    .filter((e) => options.includeDrafts || e.status === 'confirmed')
    .filter((e) => {
      const [year, month] = (e.transactionDate || '').split('-').map(Number);
      if (year !== options.year) return false;
      return !options.quarter || Math.ceil(month / 3) === options.quarter;
    })
    .sort((a, b) => a.transactionDate.localeCompare(b.transactionDate));
}

const FONT = 'Times New Roman';
const BORDER = { style: 'thin' as const, color: { argb: 'FF000000' } };
const ALL_BORDERS = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };

function text(
  cell: Cell,
  value: string,
  style: { bold?: boolean; italic?: boolean; size?: number; align?: 'left' | 'center' | 'right' } = {}
) {
  cell.value = value;
  cell.font = { name: FONT, size: style.size || 12, bold: style.bold, italic: style.italic };
  cell.alignment = { horizontal: style.align || 'left', vertical: 'middle', wrapText: true };
}

/** Phần thân sổ: một dòng gồm các ô trước cột "Số tiền", rồi số tiền. */
class LedgerBody {
  constructor(
    private sheet: Worksheet,
    private columns: number,
    public row: number
  ) {}

  get amountColumn(): string {
    return this.sheet.getColumn(this.columns).letter;
  }

  add(
    leading: string[],
    amount: number | null | { formula: string; result: number },
    bold = false
  ): number {
    const row = this.sheet.getRow(this.row);
    // Dòng tiêu đề hoặc cộng chỉ có diễn giải, nằm ở cột cuối trước "Số tiền".
    const cells = leading.length === 1 ? [...Array(this.columns - 2).fill(''), leading[0]] : leading;
    cells.forEach((value, i) =>
      text(row.getCell(i + 1), value, {
        bold,
        align: i === cells.length - 1 ? 'left' : 'center',
      })
    );
    const amountCell = row.getCell(this.columns);
    amountCell.value = amount;
    amountCell.numFmt = '#,##0';
    amountCell.font = { name: FONT, size: 12, bold };
    amountCell.alignment = { horizontal: 'right', vertical: 'middle' };
    for (let c = 1; c <= this.columns; c++) row.getCell(c).border = ALL_BORDERS;
    return this.row++;
  }

  sum(label: string, from: number, to: number, result: number): number {
    const col = this.amountColumn;
    const formula = to >= from ? `SUM(${col}${from}:${col}${to})` : '0';
    return this.add([label], { formula, result }, true);
  }
}

function renderHeader(
  sheet: Worksheet,
  template: ExportTemplate,
  profile: BusinessProfile,
  options: ExportOptions
): LedgerBody {
  const isSimple = template.code === 'S1a-HKD';
  const columns = isSimple ? 3 : 4;
  sheet.columns = (isSimple ? [18, 62, 26] : [16, 16, 62, 26]).map((width) => ({ width }));
  const last = sheet.getColumn(columns).letter;
  const beforeLast = sheet.getColumn(columns - 1).letter;

  const name = profile.businessName || profile.name || '';
  const address = profile.businessAddress || profile.province || '';
  const left = [
    `HỘ, CÁ NHÂN KINH DOANH: ${name}`,
    `Địa chỉ: ${address}`,
    `Mã số thuế: ${profile.taxCode || ''}`,
  ];
  left.forEach((value, i) => {
    sheet.mergeCells(`A${i + 1}:${beforeLast}${i + 1}`);
    text(sheet.getCell(`A${i + 1}`), value, { bold: i === 0 });
  });
  text(sheet.getCell(`${last}1`), `Mẫu số ${template.code}`, { bold: true, align: 'center' });
  sheet.mergeCells(`${last}2:${last}3`);
  text(
    sheet.getCell(`${last}2`),
    '(Kèm theo Thông tư số 152/2025/TT-BTC ngày 31 tháng 12 năm 2025 của Bộ trưởng Bộ Tài chính)',
    { italic: true, size: 9, align: 'center' }
  );
  sheet.getRow(2).height = 26;
  sheet.getRow(3).height = 26;

  const titles: Array<[string, Parameters<typeof text>[2]]> = [
    [template.name.toUpperCase(), { bold: true, size: 14, align: 'center' }],
    [`Địa điểm kinh doanh: ${address}`, { align: 'center' }],
    [`Kỳ kê khai: ${periodLabel(options)}`, { align: 'center' }],
    ['Đơn vị tính: đồng', { italic: true, align: 'right' }],
  ];
  titles.forEach(([value, style], i) => {
    const row = 5 + i;
    sheet.mergeCells(`A${row}:${last}${row}`);
    text(sheet.getCell(`A${row}`), value, style);
  });

  const head = { bold: true, align: 'center' as const };
  let row = 9;
  if (isSimple) {
    ['Ngày tháng', 'Diễn giải', 'Số tiền'].forEach((h, i) =>
      text(sheet.getRow(row).getCell(i + 1), h, head)
    );
  } else {
    text(sheet.getCell('A9'), 'Chứng từ', head);
    text(sheet.getCell('C9'), 'Diễn giải', head);
    text(sheet.getCell('D9'), 'Số tiền', head);
    text(sheet.getCell('A10'), 'Số hiệu', head);
    text(sheet.getCell('B10'), 'Ngày, tháng', head);
    sheet.mergeCells('A9:B9');
    sheet.mergeCells('C9:C10');
    sheet.mergeCells('D9:D10');
    row = 10;
  }
  row++;
  (isSimple ? ['A', 'B', '1'] : ['A', 'B', 'C', '1']).forEach((h, i) =>
    text(sheet.getRow(row).getCell(i + 1), h, { italic: true, size: 10, align: 'center' })
  );
  for (let r = 9; r <= row; r++) {
    for (let c = 1; c <= columns; c++) sheet.getRow(r).getCell(c).border = ALL_BORDERS;
  }
  return new LedgerBody(sheet, columns, row + 1);
}

function renderFooter(sheet: Worksheet, body: LedgerBody, notes: string[]) {
  const last = body.amountColumn;
  for (const note of notes) {
    sheet.mergeCells(`A${body.row}:${last}${body.row}`);
    text(sheet.getCell(`A${body.row}`), note, { italic: true, size: 10 });
    sheet.getRow(body.row).height = 28;
    body.row++;
  }
  body.row++;
  const lines: Array<[string, Parameters<typeof text>[2]]> = [
    ['Ngày ... tháng ... năm ...', { italic: true, align: 'center' }],
    ['NGƯỜI ĐẠI DIỆN HỘ KINH DOANH/\nCÁ NHÂN KINH DOANH', { bold: true, align: 'center' }],
    ['(Ký, ghi rõ họ tên, đóng dấu (nếu có))', { italic: true, align: 'center' }],
  ];
  const from = sheet.getColumn(sheet.getColumn(last).number - 1).letter;
  lines.forEach(([value, style], i) => {
    const row = body.row + i;
    sheet.mergeCells(`${from}${row}:${last}${row}`);
    text(sheet.getCell(`${from}${row}`), value, style);
    if (i === 1) sheet.getRow(row).height = 34;
  });
}

const NOTE_QUARTER =
  'Ghi chú: ngưỡng 1 tỷ đồng xét theo cả năm, nên các dòng thuế chỉ được tính khi xuất sổ cả năm.';

const total = (entries: BookEntry[]) => entries.reduce((sum, e) => sum + e.amount, 0);

export async function buildLedgerWorkbook(
  template: ExportTemplate,
  profile: BusinessProfile,
  entries: BookEntry[],
  options: ExportOptions
) {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Ledgerstead';
  const sheet = workbook.addWorksheet(template.code, {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToHeight: 0 },
  });

  const inPeriod = entriesInPeriod(entries, options);
  const revenue = inPeriod.filter((e) => e.transactionType === 'Doanh thu');
  const expenses = inPeriod.filter((e) => e.transactionType === 'Chi phí');
  const isFullYear = !options.quarter;
  const fallback = defaultTaxCategory(profile.businessType);
  const body = renderHeader(sheet, template, profile, options);
  const notes: string[] = [];
  let rowCount = revenue.length;

  const lineOf = (e: BookEntry) => [e.documentNumber, formatDateVN(e.transactionDate), e.description];
  const vnd = (n: number) => new Intl.NumberFormat('vi-VN').format(n);
  const year = summarizeYear(entries, options.year, fallback);

  if (template.code === 'S1a-HKD') {
    const first = body.row;
    revenue.forEach((e) => body.add([formatDateVN(e.transactionDate), e.description], e.amount));
    body.sum('Tổng cộng', first, body.row - 1, total(revenue));
  } else if (template.code === 'S2a-HKD') {
    const tax = calculateHouseholdTax(year.revenueByCategory, options.year);
    const showPit = isFullYear && !tax.requiresIncomeMethod;
    const vatRows: number[] = [];
    const pitRows: number[] = [];
    let index = 0;
    for (const id of TAX_CATEGORY_IDS) {
      const items = revenue.filter((e) => (e.taxCategory || fallback) === id);
      if (items.length === 0) continue;
      index++;
      const line = tax.breakdown.find((b) => b.category === id)!;
      body.add([`${index}. Ngành nghề: ${HOUSEHOLD_TAX_RATES[id].name}`], null, true);
      const first = body.row;
      items.forEach((e) => body.add(lineOf(e), e.amount));
      body.sum(`Tổng cộng (${index})`, first, body.row - 1, total(items));
      vatRows.push(body.add([`Thuế GTGT (${line.vatRate}%)`], isFullYear ? line.vatAmount : null));
      pitRows.push(body.add([`Thuế TNCN (${line.pitRate}%)`], showPit ? line.pitAmount : null));
    }
    const sumOf = (rows: number[], result: number) => ({
      formula: rows.map((r) => `${body.amountColumn}${r}`).join('+') || '0',
      result,
    });
    body.add(['Tổng số thuế GTGT phải nộp'], isFullYear ? sumOf(vatRows, tax.totalVat) : null, true);
    body.add(['Tổng số thuế TNCN phải nộp'], showPit ? sumOf(pitRows, tax.totalPit) : null, true);

    if (!isFullYear) notes.push(NOTE_QUARTER);
    else if (tax.isTaxExempt) {
      notes.push(
        'Ghi chú: doanh thu năm không quá 1 tỷ đồng nên không phải nộp thuế. Có thể dùng Mẫu số S1a-HKD.'
      );
    } else if (tax.requiresIncomeMethod) {
      notes.push(
        'Ghi chú: doanh thu năm trên 3 tỷ đồng, thuế TNCN phải tính trên thu nhập. Dùng Mẫu số S2c-HKD.'
      );
    } else {
      notes.push(
        `Ghi chú: thuế GTGT tính trên toàn bộ doanh thu; thuế TNCN tính trên phần vượt ${vnd(ANNUAL_TAX_EXEMPTION_THRESHOLD)} đồng.`
      );
    }
    if (showPit && tax.pitReductionAmount > 0) {
      notes.push(
        `Nếu đủ điều kiện giảm 30% theo Nghị định 398/2026/NĐ-CP, thuế TNCN còn ${vnd(tax.totalPit - tax.pitReductionAmount)} đồng.`
      );
    }
  } else {
    rowCount += expenses.length;
    const revenueRow = body.add(
      ['1. Doanh thu bán hàng hóa, dịch vụ'],
      { formula: revenue.length ? `SUM(D${body.row + 1}:D${body.row + revenue.length})` : '0', result: total(revenue) },
      true
    );
    revenue.forEach((e) => body.add(lineOf(e), e.amount));

    const expenseRow = body.add(['2. Chi phí hợp lý'], null, true);
    const groupRows: number[] = [];
    for (const group of EXPENSE_CATEGORIES) {
      const items = expenses.filter((e) => (e.expenseCategory || 'other') === group.id);
      groupRows.push(
        body.add([group.formText], {
          formula: items.length ? `SUM(D${body.row + 1}:D${body.row + items.length})` : '0',
          result: total(items),
        })
      );
      items.forEach((e) => body.add(lineOf(e), e.amount));
    }
    sheet.getCell(`D${expenseRow}`).value = {
      formula: groupRows.map((r) => `D${r}`).join('+'),
      result: total(expenses),
    };

    const difference = total(revenue) - total(expenses);
    const differenceRow = body.add(
      ['3. Chênh lệch {(3) = (1) - (2)}'],
      { formula: `D${revenueRow}-D${expenseRow}`, result: difference },
      true
    );
    const annualRevenue = Object.values(year.revenueByCategory).reduce((a, b) => a + (b || 0), 0);
    const pit = calculateIncomeMethodPit(annualRevenue, year.expense, options.year);
    const isExempt = annualRevenue <= ANNUAL_TAX_EXEMPTION_THRESHOLD;
    body.add(
      ['4. Tổng số thuế TNCN phải nộp {(4) = (3) x thuế suất}'],
      !isFullYear
        ? null
        : { formula: isExempt ? '0' : `ROUND(MAX(D${differenceRow},0)*${pit.rate}%,0)`, result: pit.pit },
      true
    );
    if (!isFullYear) notes.push(NOTE_QUARTER);
    else if (isExempt) {
      notes.push('Ghi chú: doanh thu năm không quá 1 tỷ đồng nên không phải nộp thuế TNCN.');
    } else {
      notes.push(
        `Ghi chú: thuế suất ${pit.rate}% theo mức doanh thu năm. Chi phí chỉ được trừ khi hợp lệ theo pháp luật về thuế.`
      );
      if (pit.reduction > 0) {
        notes.push(
          `Nếu đủ điều kiện giảm 30% theo Nghị định 398/2026/NĐ-CP, thuế TNCN còn ${vnd(pit.pitDue)} đồng.`
        );
      }
    }
  }

  renderFooter(sheet, body, notes);
  const suffix = options.quarter ? `${options.year}-Q${options.quarter}` : String(options.year);
  return { workbook, rowCount, fileName: `${template.code}_${profile.taxCode || 'HKD'}_${suffix}.xlsx` };
}

export async function generateAndDownloadExcel(
  template: ExportTemplate,
  profile: BusinessProfile,
  entries: BookEntry[],
  options: ExportOptions
): Promise<{ fileName: string; rowCount: number }> {
  const { workbook, rowCount, fileName } = await buildLedgerWorkbook(
    template,
    profile,
    entries,
    options
  );
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { fileName, rowCount };
}
