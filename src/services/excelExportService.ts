import ExcelJS from 'exceljs';
import { BookEntry, BusinessProfile, ExportTemplate } from '../types';
import { formatVND } from '../utils/formatters';

export const BUILT_IN_TEMPLATES: ExportTemplate[] = [
  {
    id: 'tpl_s2a_daily',
    templateId: 'tpl_s2a_daily',
    templateCode: 'S2a-HKD-DAILY',
    templateName: 'Sổ chi tiết doanh thu, chi phí theo ngày (Mẫu S2a-HKD)',
    legalReferenceTitle: 'Thông tư hướng dẫn chế độ kế toán cho hộ kinh doanh',
    legalReferenceNumber: 'Thông tư số 88/2021/TT-BTC',
    effectiveFrom: '2022-01-01',
    effectiveTo: '',
    officialSourceTitle: 'Cổng thông tin điện tử Bộ Tài chính',
    officialSourceUrl: 'https://mof.gov.vn',
    reviewStatus: 'verified',
    applicableScenario: 'Dành cho hộ kinh doanh phát sinh nhiều giao dịch mỗi ngày, cần chi tiết theo từng ngày hạch toán.',
    requiredProfileFields: ['name', 'taxCode', 'province'],
    requiredEntryFields: ['transactionDate', 'documentNumber', 'description', 'amount', 'transactionType'],
    groupingRule: 'daily',
  },
  {
    id: 'tpl_s2a_monthly',
    templateId: 'tpl_s2a_monthly',
    templateCode: 'S2a-HKD-MONTHLY',
    templateName: 'Sổ chi tiết doanh thu, chi phí theo tháng (Mẫu S2a-HKD)',
    legalReferenceTitle: 'Thông tư hướng dẫn chế độ kế toán cho hộ kinh doanh',
    legalReferenceNumber: 'Thông tư số 88/2021/TT-BTC',
    effectiveFrom: '2022-01-01',
    effectiveTo: '',
    officialSourceTitle: 'Cổng thông tin điện tử Bộ Tài chính',
    officialSourceUrl: 'https://mof.gov.vn',
    reviewStatus: 'verified',
    applicableScenario: 'Dành cho hộ kinh doanh lập sổ tổng hợp theo từng tháng hoặc theo quý để nộp thuế.',
    requiredProfileFields: ['name', 'taxCode'],
    requiredEntryFields: ['transactionDate', 'documentNumber', 'description', 'amount', 'transactionType'],
    groupingRule: 'monthly',
  },
  {
    id: 'tpl_s1_hkd',
    templateId: 'tpl_s1_hkd',
    templateCode: 'S1-HKD',
    templateName: 'Sổ chi tiết doanh thu bán hàng hóa, dịch vụ (Mẫu S1-HKD)',
    legalReferenceTitle: 'Thông tư hướng dẫn chế độ kế toán cho hộ kinh doanh',
    legalReferenceNumber: 'Thông tư số 88/2021/TT-BTC',
    effectiveFrom: '2022-01-01',
    effectiveTo: '',
    officialSourceTitle: 'Cổng thông tin điện tử Bộ Tài chính',
    officialSourceUrl: 'https://mof.gov.vn',
    reviewStatus: 'verified',
    applicableScenario: 'Chỉ theo dõi doanh thu bán hàng hóa và cung cấp dịch vụ để tính thuế GTGT và TNCN.',
    requiredProfileFields: ['name', 'taxCode'],
    requiredEntryFields: ['transactionDate', 'documentNumber', 'description', 'amount'],
    groupingRule: 'monthly',
  },
];

export function sanitizeSheetName(rawName: string): string {
  // Excel forbidden characters: \ / ? * : [ ]
  let clean = rawName.replace(/[\/\\?*:[\]]/g, '-').trim();
  // Max length 31 chars in Excel
  if (clean.length > 31) {
    clean = clean.substring(0, 31);
  }
  return clean || 'Sheet1';
}

function formatDateVN(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
};

export async function generateAndDownloadExcel(
  template: ExportTemplate,
  profile: BusinessProfile,
  entries: BookEntry[],
  options?: { includeDrafts?: boolean }
): Promise<{ fileName: string; rowCount: number }> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KêDễ AI - Hộ kinh doanh';
  workbook.lastModifiedBy = profile.name || 'KêDễ AI';
  workbook.created = new Date();
  workbook.modified = new Date();

  // Filter entries
  const targetEntries = (entries || []).filter(e => {
    if (options?.includeDrafts) return true;
    return e.status === 'confirmed';
  });

  // Sort ascending by date
  targetEntries.sort((a, b) => a.transactionDate.localeCompare(b.transactionDate));

  if (template.groupingRule === 'daily') {
    // 1. Group by day
    const dayGroups: Record<string, BookEntry[]> = {};
    targetEntries.forEach(e => {
      const d = e.transactionDate || 'Chua-phan-ngay';
      if (!dayGroups[d]) dayGroups[d] = [];
      dayGroups[d].push(e);
    });

    const dates = Object.keys(dayGroups).sort();

    // Summary Sheet
    const summarySheet = workbook.addWorksheet('Tong-hop-thang', {
      views: [{ showGridLines: true }],
    });
    renderSheetHeader(summarySheet, profile, template, 'BẢNG TỔNG HỢP DOANH THU - CHI PHÍ');
    renderTable(summarySheet, targetEntries, true);

    // One sheet per day (if not too many, up to 28 days)
    dates.slice(0, 31).forEach(dateStr => {
      const parts = dateStr.split('-');
      const safeDateName = parts.length === 3 ? `${parts[2]}-${parts[1]}` : dateStr;
      const sheetName = sanitizeSheetName(`Ngay-${safeDateName}`);
      const daySheet = workbook.addWorksheet(sheetName, {
        views: [{ showGridLines: true }],
      });
      renderSheetHeader(daySheet, profile, template, `SỔ CHI TIẾT NGÀY ${formatDateVN(dateStr)}`);
      renderTable(daySheet, dayGroups[dateStr], false);
    });
  } else {
    // Monthly or single sheet
    const mainSheet = workbook.addWorksheet(sanitizeSheetName(template.templateCode), {
      views: [{ showGridLines: true }],
    });
    renderSheetHeader(mainSheet, profile, template, template.templateName.toUpperCase());
    renderTable(mainSheet, targetEntries, false);
  }

  // Export buffer & download in browser
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const now = new Date();
  const dateSuffix = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const fileName = `${template.templateCode}_${profile.taxCode || 'HKD'}_${dateSuffix}.xlsx`;

  // Trigger download
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);

  return { fileName, rowCount: targetEntries.length };
}

function renderSheetHeader(
  sheet: ExcelJS.Worksheet,
  profile: BusinessProfile,
  template: ExportTemplate,
  title: string
) {
  // Set column widths
  sheet.columns = [
    { key: 'colA', width: 6 },  // STT
    { key: 'colB', width: 14 }, // Ngày ghi sổ
    { key: 'colC', width: 16 }, // Số chứng từ
    { key: 'colD', width: 14 }, // Ngày chứng từ
    { key: 'colE', width: 34 }, // Diễn giải
    { key: 'colF', width: 18 }, // Doanh thu
    { key: 'colG', width: 18 }, // Chi phí
    { key: 'colH', width: 16 }, // Ghi chú / Đối tác
  ];

  // Business profile top-left
  sheet.mergeCells('A1:D1');
  const cellA1 = sheet.getCell('A1');
  cellA1.value = `Hộ kinh doanh: ${profile.name || '........................................'}`;
  cellA1.font = { name: 'Times New Roman', size: 11, bold: true };

  sheet.mergeCells('A2:D2');
  const cellA2 = sheet.getCell('A2');
  cellA2.value = `Mã số thuế: ${profile.taxCode || '........................................'}`;
  cellA2.font = { name: 'Times New Roman', size: 11 };

  sheet.mergeCells('A3:D3');
  const cellA3 = sheet.getCell('A3');
  cellA3.value = `Địa chỉ: ${profile.province || '........................................'}`;
  cellA3.font = { name: 'Times New Roman', size: 11 };

  // Legal template info top-right
  sheet.mergeCells('F1:H1');
  const cellF1 = sheet.getCell('F1');
  cellF1.value = `Mẫu số: ${template.templateCode.includes('S2a') ? 'S2a-HKD' : 'S1-HKD'}`;
  cellF1.font = { name: 'Times New Roman', size: 11, bold: true };
  cellF1.alignment = { horizontal: 'center' };

  sheet.mergeCells('F2:H2');
  const cellF2 = sheet.getCell('F2');
  cellF2.value = '(Ban hành kèm theo Thông tư số 88/2021/TT-BTC';
  cellF2.font = { name: 'Times New Roman', size: 10, italic: true };
  cellF2.alignment = { horizontal: 'center' };

  sheet.mergeCells('F3:H3');
  const cellF3 = sheet.getCell('F3');
  cellF3.value = 'ngày 11/10/2021 của Bộ Tài chính)';
  cellF3.font = { name: 'Times New Roman', size: 10, italic: true };
  cellF3.alignment = { horizontal: 'center' };

  // Title centered (14pt, bold, uppercase)
  sheet.mergeCells('A5:H5');
  const titleCell = sheet.getCell('A5');
  titleCell.value = title;
  titleCell.font = { name: 'Times New Roman', size: 14, bold: true };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(5).height = 28;

  // Subtitle / Note
  sheet.mergeCells('A6:H6');
  const subCell = sheet.getCell('A6');
  subCell.value = 'Đơn vị tính: Đồng Việt Nam (VND)';
  subCell.font = { name: 'Times New Roman', size: 11, italic: true };
  subCell.alignment = { horizontal: 'right' };

  // Empty spacer row 7
  sheet.getRow(7).height = 8;
}

function renderTable(sheet: ExcelJS.Worksheet, entries: BookEntry[], isSummary = false) {
  const headerRowIdx = 8;

  // Header row
  const headers = [
    'STT',
    'Ngày hạch toán',
    'Số hiệu CT',
    'Ngày CT',
    'Diễn giải nội dung',
    'Doanh thu (VND)',
    'Chi phí (VND)',
    'Đối tác / Ghi chú',
  ];

  const headerRow = sheet.getRow(headerRowIdx);
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Times New Roman', size: 12, bold: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder;
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF0F4F8' },
    };
  });
  headerRow.height = 26;

  // Numbering columns row (A, B, C, D, 1, 2, 3...)
  const numRowIdx = 9;
  const numRow = sheet.getRow(numRowIdx);
  ['A', 'B', 'C', 'D', 'E', '1', '2', '3'].forEach((colId, idx) => {
    const cell = numRow.getCell(idx + 1);
    cell.value = colId;
    cell.font = { name: 'Times New Roman', size: 10, italic: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = thinBorder;
  });
  numRow.height = 18;

  // Data rows
  let curRowIdx = 10;
  let totalRevenue = 0;
  let totalExpense = 0;

  if (entries.length === 0) {
    const emptyRow = sheet.getRow(curRowIdx);
    sheet.mergeCells(`A${curRowIdx}:H${curRowIdx}`);
    const emptyCell = emptyRow.getCell(1);
    emptyCell.value = 'Chưa có giao dịch hạch toán nào.';
    emptyCell.font = { name: 'Times New Roman', size: 11, italic: true };
    emptyCell.alignment = { horizontal: 'center', vertical: 'middle' };
    emptyCell.border = thinBorder;
    curRowIdx++;
  } else {
    entries.forEach((entry, idx) => {
      const row = sheet.getRow(curRowIdx);
      const isRev = entry.transactionType === 'Doanh thu';
      const isExp = entry.transactionType === 'Chi phí';

      if (isRev) totalRevenue += entry.amount;
      if (isExp) totalExpense += entry.amount;

      // STT
      const cell1 = row.getCell(1);
      cell1.value = idx + 1;
      cell1.alignment = { horizontal: 'center', vertical: 'middle' };
      cell1.font = { name: 'Times New Roman', size: 11 };
      cell1.border = thinBorder;

      // Ngày hạch toán
      const cell2 = row.getCell(2);
      cell2.value = formatDateVN(entry.transactionDate);
      cell2.alignment = { horizontal: 'center', vertical: 'middle' };
      cell2.font = { name: 'Times New Roman', size: 11 };
      cell2.border = thinBorder;

      // Số hiệu CT
      const cell3 = row.getCell(3);
      cell3.value = entry.documentNumber;
      cell3.alignment = { horizontal: 'center', vertical: 'middle' };
      cell3.font = { name: 'Times New Roman', size: 11 };
      cell3.border = thinBorder;

      // Ngày CT
      const cell4 = row.getCell(4);
      cell4.value = formatDateVN(entry.transactionDate);
      cell4.alignment = { horizontal: 'center', vertical: 'middle' };
      cell4.font = { name: 'Times New Roman', size: 11 };
      cell4.border = thinBorder;

      // Diễn giải
      const cell5 = row.getCell(5);
      cell5.value = entry.description;
      cell5.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      cell5.font = { name: 'Times New Roman', size: 11 };
      cell5.border = thinBorder;

      // Doanh thu
      const cell6 = row.getCell(6);
      cell6.value = isRev ? entry.amount : null;
      cell6.numFmt = '#,##0';
      cell6.alignment = { horizontal: 'right', vertical: 'middle' };
      cell6.font = { name: 'Times New Roman', size: 11 };
      cell6.border = thinBorder;

      // Chi phí
      const cell7 = row.getCell(7);
      cell7.value = isExp ? entry.amount : null;
      cell7.numFmt = '#,##0';
      cell7.alignment = { horizontal: 'right', vertical: 'middle' };
      cell7.font = { name: 'Times New Roman', size: 11 };
      cell7.border = thinBorder;

      // Đối tác
      const cell8 = row.getCell(8);
      cell8.value = entry.partnerName || entry.paymentMethod || '';
      cell8.alignment = { horizontal: 'left', vertical: 'middle' };
      cell8.font = { name: 'Times New Roman', size: 11 };
      cell8.border = thinBorder;

      row.height = 22;
      curRowIdx++;
    });
  }

  // Total row (Bold "Tổng cộng", deterministic totals, #,##0 format)
  const totalRow = sheet.getRow(curRowIdx);
  sheet.mergeCells(`A${curRowIdx}:E${curRowIdx}`);
  const totalLabel = totalRow.getCell(1);
  totalLabel.value = 'TỔNG CỘNG';
  totalLabel.font = { name: 'Times New Roman', size: 12, bold: true };
  totalLabel.alignment = { horizontal: 'center', vertical: 'middle' };
  totalLabel.border = thinBorder;

  // Apply borders to merged total cells
  for (let c = 1; c <= 5; c++) {
    totalRow.getCell(c).border = thinBorder;
  }

  const totalRevCell = totalRow.getCell(6);
  totalRevCell.value = totalRevenue;
  totalRevCell.numFmt = '#,##0';
  totalRevCell.font = { name: 'Times New Roman', size: 12, bold: true };
  totalRevCell.alignment = { horizontal: 'right', vertical: 'middle' };
  totalRevCell.border = thinBorder;

  const totalExpCell = totalRow.getCell(7);
  totalExpCell.value = totalExpense;
  totalExpCell.numFmt = '#,##0';
  totalExpCell.font = { name: 'Times New Roman', size: 12, bold: true };
  totalExpCell.alignment = { horizontal: 'right', vertical: 'middle' };
  totalExpCell.border = thinBorder;

  const totalNoteCell = totalRow.getCell(8);
  totalNoteCell.value = '';
  totalNoteCell.border = thinBorder;

  totalRow.height = 26;
  curRowIdx += 2;

  // Signatures section
  const signDateRow = sheet.getRow(curRowIdx);
  sheet.mergeCells(`F${curRowIdx}:H${curRowIdx}`);
  const signDateCell = signDateRow.getCell(6);
  const now = new Date();
  signDateCell.value = `Ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}`;
  signDateCell.font = { name: 'Times New Roman', size: 11, italic: true };
  signDateCell.alignment = { horizontal: 'center' };
  curRowIdx++;

  const signTitleRow = sheet.getRow(curRowIdx);
  sheet.mergeCells(`A${curRowIdx}:C${curRowIdx}`);
  const makerTitle = signTitleRow.getCell(1);
  makerTitle.value = 'NGƯỜI LẬP BIỂU';
  makerTitle.font = { name: 'Times New Roman', size: 11, bold: true };
  makerTitle.alignment = { horizontal: 'center' };

  sheet.mergeCells(`F${curRowIdx}:H${curRowIdx}`);
  const ownerTitle = signTitleRow.getCell(6);
  ownerTitle.value = 'CHỦ HỘ KINH DOANH';
  ownerTitle.font = { name: 'Times New Roman', size: 11, bold: true };
  ownerTitle.alignment = { horizontal: 'center' };
  curRowIdx++;

  const signNoteRow = sheet.getRow(curRowIdx);
  sheet.mergeCells(`A${curRowIdx}:C${curRowIdx}`);
  const makerNote = signNoteRow.getCell(1);
  makerNote.value = '(Ký, ghi rõ họ tên)';
  makerNote.font = { name: 'Times New Roman', size: 10, italic: true };
  makerNote.alignment = { horizontal: 'center' };

  sheet.mergeCells(`F${curRowIdx}:H${curRowIdx}`);
  const ownerNote = signNoteRow.getCell(6);
  ownerNote.value = '(Ký, ghi rõ họ tên, đóng dấu nếu có)';
  ownerNote.font = { name: 'Times New Roman', size: 10, italic: true };
  ownerNote.alignment = { horizontal: 'center' };
}
