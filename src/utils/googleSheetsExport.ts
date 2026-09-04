import { BookEntry } from '../types';
import { BusinessExportInfo, ExportOptions } from './excelTemplateExport';
import { auth } from '../lib/firebase';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';

export const GOOGLE_SHEETS_MINIMUM_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

let inMemoryGoogleAccessToken: string | null = null;

export function setCachedGoogleAccessToken(token: string | null) {
  inMemoryGoogleAccessToken = token;
}

export function getCachedGoogleAccessToken(): string | null {
  return inMemoryGoogleAccessToken;
}

/**
 * Builds the Google Sheets API v4 spreadsheet payload.
 * Generates exact sheets, cells, formulas, formatting, alignments, and merges.
 */
export function buildGoogleSheetsPayload(
  templateType: 'S1a' | 'S2a',
  entries: BookEntry[],
  businessInfo: BusinessExportInfo,
  options: ExportOptions = {},
  selectedDatesOrMonths?: string[]
): any {
  const includeTotals = options.includeTotals !== false;
  const includeDrafts = !!options.includeDrafts;
  const includeZeroDays = !!options.includeZeroDays;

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

  const cleanBusinessName = businessInfo.businessName || 'Hộ kinh doanh';
  const yearStr = (options.startDate ? options.startDate.slice(0, 4) : '') || new Date().getFullYear().toString();

  const spreadsheetTitle = templateType === 'S1a'
    ? `Sổ chi tiết doanh thu S1a-HKD - ${cleanBusinessName} - ${yearStr}`
    : `Sổ doanh thu S2a-HKD - ${cleanBusinessName} - ${yearStr}`;

  const sheets: any[] = [];

  if (templateType === 'S1a') {
    // ---------------------- DAILY_REGISTER (S1a-HKD) ----------------------
    const entriesByDate = new Map<string, BookEntry[]>();
    for (const entry of validEntries) {
      const d = (entry.transactionDate || '').slice(0, 10);
      if (!d) continue;
      if (!entriesByDate.has(d)) entriesByDate.set(d, []);
      entriesByDate.get(d)!.push(entry);
    }

    let datesToRender: string[] = [];
    if (selectedDatesOrMonths && selectedDatesOrMonths.length > 0) {
      datesToRender = selectedDatesOrMonths;
    } else {
      datesToRender = Array.from(entriesByDate.keys()).sort();
    }

    if (!includeZeroDays) {
      datesToRender = datesToRender.filter((d) => (entriesByDate.get(d) || []).length > 0);
    }

    if (datesToRender.length === 0) {
      // Fallback empty sheet
      sheets.push({
        properties: { title: 'S1a-HKD' },
        data: [{
          startRow: 0,
          startColumn: 0,
          rowData: [{
            values: [{
              userEnteredValue: { stringValue: 'Không có dữ liệu phát sinh trong kỳ đã chọn.' },
              userEnteredFormat: { textFormat: { bold: true } }
            }]
          }]
        }]
      });
    } else {
      const monthsEncountered = new Set<string>();

      for (const dateStr of datesToRender) {
        const parts = dateStr.split('-');
        const yyyy = parts[0] || '';
        const mm = parts[1] || '';
        const dd = parts[2] || '';
        monthsEncountered.add(`${yyyy}-${mm}`);

        // Google Sheets supports dd/MM tab names
        const tabTitle = `${dd}/${mm}`;
        const dayEntries = entriesByDate.get(dateStr) || [];

        const rowData: any[] = [];

        // Row 0: Business Name (col 0) & Legal Label (col 2)
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `HỘ, CÁ NHÂN KINH DOANH: ${businessInfo.businessName}` },
              userEnteredFormat: { textFormat: { bold: true, fontFamily: 'Times New Roman' } }
            },
            {},
            {
              userEnteredValue: { stringValue: businessInfo.legalLabel || 'Mẫu số S1a-HKD' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'RIGHT'
              }
            }
          ]
        });

        // Row 1: Address & Subtitle
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Địa chỉ: ${businessInfo.address || ''}` },
              userEnteredFormat: { textFormat: { fontFamily: 'Times New Roman' } }
            },
            {},
            {
              userEnteredValue: {
                stringValue: businessInfo.legalSubtitle || '(Kèm theo Thông tư số 152/2025/TT-BTC ngày 31 tháng 12 năm 2025 của Bộ trưởng Bộ Tài chính)'
              },
              userEnteredFormat: {
                textFormat: { italic: true, fontSize: 9, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'RIGHT',
                wrapStrategy: 'WRAP'
              }
            }
          ]
        });

        // Row 2: Tax Code
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Mã số thuế: ${businessInfo.taxCode || ''}` },
              userEnteredFormat: { textFormat: { fontFamily: 'Times New Roman' } }
            }
          ]
        });

        // Row 3: Blank
        rowData.push({ values: [] });

        // Row 4: Title: SỔ CHI TIẾT DOANH THU BÁN HÀNG HÓA, DỊCH VỤ
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: 'SỔ CHI TIẾT DOANH THU BÁN HÀNG HÓA, DỊCH VỤ' },
              userEnteredFormat: {
                textFormat: { bold: true, fontSize: 13, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });

        // Row 5: Location
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Địa điểm kinh doanh: ${businessInfo.businessLocation || businessInfo.address || ''}` },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });

        // Row 6: Period
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Ngày ${dd} tháng ${mm} năm ${yyyy}` },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });

        // Row 7: Blank
        rowData.push({ values: [] });

        // Row 8: Table Header: Ngày tháng | Giao dịch | Số tiền
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: 'Ngày tháng' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'Giao dịch' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'Số tiền' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            }
          ]
        });

        // Row 9: Table Code Row: A | B | 1
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: 'A' },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'B' },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: '1' },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            }
          ]
        });

        // Rows 10+: Data
        const startDataRowNumber = 11; // 1-indexed (row 10 in 0-indexed)
        if (dayEntries.length === 0) {
          rowData.push({
            values: [
              {
                userEnteredValue: { stringValue: `${dd}/${mm}/${yyyy}` },
                userEnteredFormat: { horizontalAlignment: 'CENTER', fontFamily: 'Times New Roman' }
              },
              {
                userEnteredValue: { stringValue: 'Không có giao dịch phát sinh' },
                userEnteredFormat: { fontFamily: 'Times New Roman' }
              },
              {
                userEnteredValue: { numberValue: 0 },
                userEnteredFormat: {
                  numberFormat: { type: 'NUMBER', pattern: '#,##0' },
                  horizontalAlignment: 'RIGHT',
                  fontFamily: 'Times New Roman'
                }
              }
            ]
          });
        } else {
          for (const entry of dayEntries) {
            let desc = entry.description || '';
            if (entry.paymentMethod) {
              desc = `${desc} (${entry.paymentMethod})`;
            }
            if (entry.status === 'draft') {
              desc = `[BẢN NHÁP] ${desc}`;
            }

            rowData.push({
              values: [
                {
                  userEnteredValue: { stringValue: `${dd}/${mm}/${yyyy}` },
                  userEnteredFormat: { horizontalAlignment: 'CENTER', fontFamily: 'Times New Roman' }
                },
                {
                  userEnteredValue: { stringValue: desc },
                  userEnteredFormat: { horizontalAlignment: 'LEFT', fontFamily: 'Times New Roman', wrapStrategy: 'WRAP' }
                },
                {
                  userEnteredValue: { numberValue: entry.amount || 0 },
                  userEnteredFormat: {
                    numberFormat: { type: 'NUMBER', pattern: '#,##0' },
                    horizontalAlignment: 'RIGHT',
                    fontFamily: 'Times New Roman'
                  }
                }
              ]
            });
          }
        }

        const endDataRowNumber = 10 + Math.max(dayEntries.length, 1);

        // Total Row
        if (includeTotals) {
          rowData.push({
            values: [
              {
                userEnteredValue: { stringValue: 'Tổng cộng' },
                userEnteredFormat: { textFormat: { bold: true, fontFamily: 'Times New Roman' } }
              },
              {},
              {
                userEnteredValue: { formulaValue: `=SUM(C${startDataRowNumber}:C${endDataRowNumber})` },
                userEnteredFormat: {
                  numberFormat: { type: 'NUMBER', pattern: '#,##0' },
                  textFormat: { bold: true, fontFamily: 'Times New Roman' },
                  horizontalAlignment: 'RIGHT'
                }
              }
            ]
          });
        }

        // Signatures
        rowData.push({ values: [] });
        rowData.push({
          values: [
            {},
            {},
            {
              userEnteredValue: { stringValue: `Ngày ${dd} tháng ${mm} năm ${yyyy}` },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });
        rowData.push({
          values: [
            {},
            {},
            {
              userEnteredValue: { stringValue: 'NGƯỜI ĐẠI DIỆN HỘ KINH DOANH/\nCÁ NHÂN KINH DOANH' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                wrapStrategy: 'WRAP'
              }
            }
          ]
        });
        rowData.push({
          values: [
            {},
            {},
            {
              userEnteredValue: { stringValue: '(Ký, ghi rõ họ tên, đóng dấu (nếu có))' },
              userEnteredFormat: {
                textFormat: { italic: true, fontSize: 9, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });

        sheets.push({
          properties: {
            title: tabTitle,
            gridProperties: {
              frozenRowCount: 10
            }
          },
          data: [{
            startRow: 0,
            startColumn: 0,
            rowData
          }],
          merges: [
            { startRowIndex: 4, endRowIndex: 5, startColumnIndex: 0, endColumnIndex: 3 },
            { startRowIndex: 5, endRowIndex: 6, startColumnIndex: 0, endColumnIndex: 3 },
            { startRowIndex: 6, endRowIndex: 7, startColumnIndex: 0, endColumnIndex: 3 }
          ]
        });
      }

      // Add Monthly summary tabs for DAILY_REGISTER: e.g. TỔNG THÁNG 2
      for (const mStr of Array.from(monthsEncountered).sort()) {
        const [mY, mM] = mStr.split('-');
        const monthNum = parseInt(mM, 10) || 1;
        const summaryTabTitle = `TỔNG THÁNG ${monthNum}`;

        const monthEntries = validEntries.filter((e) => (e.transactionDate || '').startsWith(mStr));
        const monthDates = Array.from(new Set(monthEntries.map((e) => (e.transactionDate || '').slice(0, 10)))).sort();

        const summaryRowData: any[] = [];
        summaryRowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `BẢNG TỔNG HỢP DOANH THU THÁNG ${monthNum}/${mY}` },
              userEnteredFormat: { textFormat: { bold: true, fontSize: 13, fontFamily: 'Times New Roman' } }
            }
          ]
        });
        summaryRowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Hộ kinh doanh: ${businessInfo.businessName} - MST: ${businessInfo.taxCode}` },
              userEnteredFormat: { textFormat: { italic: true, fontFamily: 'Times New Roman' } }
            }
          ]
        });
        summaryRowData.push({ values: [] });

        // Header: Ngày tháng | Số giao dịch | Tổng doanh thu
        summaryRowData.push({
          values: [
            {
              userEnteredValue: { stringValue: 'Ngày tháng' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'Số giao dịch' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'Tổng doanh thu (VND)' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            }
          ]
        });

        // Code row
        summaryRowData.push({
          values: [
            {
              userEnteredValue: { stringValue: 'A' },
              userEnteredFormat: { textFormat: { italic: true }, horizontalAlignment: 'CENTER' }
            },
            {
              userEnteredValue: { stringValue: 'B' },
              userEnteredFormat: { textFormat: { italic: true }, horizontalAlignment: 'CENTER' }
            },
            {
              userEnteredValue: { stringValue: '1' },
              userEnteredFormat: { textFormat: { italic: true }, horizontalAlignment: 'CENTER' }
            }
          ]
        });

        const startSumRow = 6;
        if (monthDates.length === 0) {
          summaryRowData.push({
            values: [
              { userEnteredValue: { stringValue: `Tháng ${monthNum}` } },
              { userEnteredValue: { numberValue: 0 } },
              {
                userEnteredValue: { numberValue: 0 },
                userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0' } }
              }
            ]
          });
        } else {
          for (const d of monthDates) {
            const dayList = monthEntries.filter((e) => (e.transactionDate || '').startsWith(d));
            const dayTotal = dayList.reduce((sum, e) => sum + (e.amount || 0), 0);
            const [y, m, day] = d.split('-');

            summaryRowData.push({
              values: [
                {
                  userEnteredValue: { stringValue: `${day}/${m}/${y}` },
                  userEnteredFormat: { horizontalAlignment: 'CENTER' }
                },
                {
                  userEnteredValue: { numberValue: dayList.length },
                  userEnteredFormat: { horizontalAlignment: 'CENTER' }
                },
                {
                  userEnteredValue: { numberValue: dayTotal },
                  userEnteredFormat: {
                    numberFormat: { type: 'NUMBER', pattern: '#,##0' },
                    horizontalAlignment: 'RIGHT'
                  }
                }
              ]
            });
          }
        }

        const endSumRow = 5 + Math.max(monthDates.length, 1);

        // Total row
        summaryRowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Tổng cộng tháng ${monthNum}` },
              userEnteredFormat: { textFormat: { bold: true } }
            },
            {},
            {
              userEnteredValue: { formulaValue: `=SUM(C${startSumRow}:C${endSumRow})` },
              userEnteredFormat: {
                textFormat: { bold: true },
                numberFormat: { type: 'NUMBER', pattern: '#,##0' },
                horizontalAlignment: 'RIGHT'
              }
            }
          ]
        });

        sheets.push({
          properties: {
            title: summaryTabTitle,
            gridProperties: { frozenRowCount: 5 }
          },
          data: [{
            startRow: 0,
            startColumn: 0,
            rowData: summaryRowData
          }]
        });
      }
    }
  } else {
    // ---------------------- MONTHLY_REGISTER (S2a-HKD) ----------------------
    const entriesByMonth = new Map<string, BookEntry[]>();
    for (const entry of validEntries) {
      const m = (entry.transactionDate || '').slice(0, 7);
      if (!m) continue;
      if (!entriesByMonth.has(m)) entriesByMonth.set(m, []);
      entriesByMonth.get(m)!.push(entry);
    }

    let monthsToRender: string[] = [];
    if (selectedDatesOrMonths && selectedDatesOrMonths.length > 0) {
      monthsToRender = selectedDatesOrMonths;
    } else {
      monthsToRender = Array.from(entriesByMonth.keys()).sort();
    }

    if (monthsToRender.length === 0) {
      sheets.push({
        properties: { title: 'THÁNG 1' },
        data: [{
          startRow: 0,
          startColumn: 0,
          rowData: [{
            values: [{
              userEnteredValue: { stringValue: 'Không có dữ liệu phát sinh trong kỳ đã chọn.' },
              userEnteredFormat: { textFormat: { bold: true } }
            }]
          }]
        }]
      });
    } else {
      for (const monthStr of monthsToRender) {
        const [yyyy, mm] = monthStr.split('-');
        const monthNum = parseInt(mm, 10) || 1;
        const tabTitle = `THÁNG ${monthNum}`;

        const monthEntries = entriesByMonth.get(monthStr) || [];
        const rowData: any[] = [];

        // Row 0: Business Info (col 0) & Legal Label (col 3)
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `HỘ, CÁ NHÂN KINH DOANH: ${businessInfo.businessName}` },
              userEnteredFormat: { textFormat: { bold: true, fontFamily: 'Times New Roman' } }
            },
            {},
            {},
            {
              userEnteredValue: { stringValue: businessInfo.legalLabel || 'Mẫu số S2a-HKD' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'RIGHT'
              }
            }
          ]
        });

        // Row 1: MST & Subtitle
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Mã số thuế: ${businessInfo.taxCode || ''}` },
              userEnteredFormat: { textFormat: { fontFamily: 'Times New Roman' } }
            },
            {},
            {},
            {
              userEnteredValue: {
                stringValue: businessInfo.legalSubtitle || '(Kèm theo Thông tư số 152/2025/TT-BTC ngày 31 tháng 12 năm 2025 của Bộ trưởng Bộ Tài chính)'
              },
              userEnteredFormat: {
                textFormat: { italic: true, fontSize: 9, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'RIGHT',
                wrapStrategy: 'WRAP'
              }
            }
          ]
        });

        // Row 2: Address
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Địa chỉ: ${businessInfo.address || ''}` },
              userEnteredFormat: { textFormat: { fontFamily: 'Times New Roman' } }
            }
          ]
        });

        // Row 3: Blank
        rowData.push({ values: [] });

        // Row 4: Title: SỔ DOANH THU BÁN HÀNG HÓA, DỊCH VỤ
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: 'SỔ DOANH THU BÁN HÀNG HÓA, DỊCH VỤ' },
              userEnteredFormat: {
                textFormat: { bold: true, fontSize: 13, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });

        // Row 5: Location
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Địa điểm kinh doanh: ${businessInfo.businessLocation || businessInfo.address || ''}` },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });

        // Row 6: Period: Kỳ kê khai: Tháng MM/YYYY
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: `Kỳ kê khai: Tháng ${mm}/${yyyy}` },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });

        // Row 7: Blank
        rowData.push({ values: [] });

        // Row 8: Table Header: Số hiệu | Ngày, tháng | Diễn giải | Số tiền
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: 'Số hiệu' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'Ngày, tháng' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'Diễn giải' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'Số tiền' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            }
          ]
        });

        // Row 9: Table Code Row: A | B | C | 1
        rowData.push({
          values: [
            {
              userEnteredValue: { stringValue: 'A' },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'B' },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: 'C' },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            },
            {
              userEnteredValue: { stringValue: '1' },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                backgroundColor: { red: 0.957, green: 0.969, blue: 0.98 }
              }
            }
          ]
        });

        // Rows 10+: Data
        const startDataRowNumber = 11;
        if (monthEntries.length === 0) {
          rowData.push({
            values: [
              { userEnteredValue: { stringValue: '-' }, userEnteredFormat: { horizontalAlignment: 'CENTER' } },
              { userEnteredValue: { stringValue: '-' }, userEnteredFormat: { horizontalAlignment: 'CENTER' } },
              { userEnteredValue: { stringValue: 'Không có phát sinh doanh thu trong tháng' } },
              {
                userEnteredValue: { numberValue: 0 },
                userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0' }, horizontalAlignment: 'RIGHT' }
              }
            ]
          });
        } else {
          const sorted = [...monthEntries].sort((a, b) => (a.transactionDate > b.transactionDate ? 1 : -1));
          for (const entry of sorted) {
            let dFormatted = entry.transactionDate || '';
            const dParts = dFormatted.split('-');
            if (dParts.length === 3) {
              dFormatted = `${dParts[2]}/${dParts[1]}`;
            }

            let desc = entry.description || '';
            if (entry.paymentMethod) {
              desc = `${desc} (${entry.paymentMethod})`;
            }
            if (entry.status === 'draft') {
              desc = `[BẢN NHÁP] ${desc}`;
            }

            rowData.push({
              values: [
                {
                  userEnteredValue: { stringValue: entry.documentNumber || '-' },
                  userEnteredFormat: { horizontalAlignment: 'CENTER', fontFamily: 'Times New Roman' }
                },
                {
                  userEnteredValue: { stringValue: dFormatted },
                  userEnteredFormat: { horizontalAlignment: 'CENTER', fontFamily: 'Times New Roman' }
                },
                {
                  userEnteredValue: { stringValue: desc },
                  userEnteredFormat: { horizontalAlignment: 'LEFT', fontFamily: 'Times New Roman', wrapStrategy: 'WRAP' }
                },
                {
                  userEnteredValue: { numberValue: entry.amount || 0 },
                  userEnteredFormat: {
                    numberFormat: { type: 'NUMBER', pattern: '#,##0' },
                    horizontalAlignment: 'RIGHT',
                    fontFamily: 'Times New Roman'
                  }
                }
              ]
            });
          }
        }

        const endDataRowNumber = 10 + Math.max(monthEntries.length, 1);

        // Total Row
        if (includeTotals) {
          rowData.push({
            values: [
              {
                userEnteredValue: { stringValue: 'Tổng cộng' },
                userEnteredFormat: { textFormat: { bold: true, fontFamily: 'Times New Roman' } }
              },
              {},
              {},
              {
                userEnteredValue: { formulaValue: `=SUM(D${startDataRowNumber}:D${endDataRowNumber})` },
                userEnteredFormat: {
                  numberFormat: { type: 'NUMBER', pattern: '#,##0' },
                  textFormat: { bold: true, fontFamily: 'Times New Roman' },
                  horizontalAlignment: 'RIGHT'
                }
              }
            ]
          });
        }

        // Signatures
        rowData.push({ values: [] });
        rowData.push({
          values: [
            {},
            {},
            {},
            {
              userEnteredValue: { stringValue: `Ngày 01 tháng ${(monthNum % 12) + 1} năm ${monthNum === 12 ? parseInt(yyyy, 10) + 1 : yyyy}` },
              userEnteredFormat: {
                textFormat: { italic: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });
        rowData.push({
          values: [
            {},
            {},
            {},
            {
              userEnteredValue: { stringValue: 'NGƯỜI ĐẠI DIỆN HỘ KINH DOANH/\nCÁ NHÂN KINH DOANH' },
              userEnteredFormat: {
                textFormat: { bold: true, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER',
                wrapStrategy: 'WRAP'
              }
            }
          ]
        });
        rowData.push({
          values: [
            {},
            {},
            {},
            {
              userEnteredValue: { stringValue: '(Ký, ghi rõ họ tên, đóng dấu (nếu có))' },
              userEnteredFormat: {
                textFormat: { italic: true, fontSize: 9, fontFamily: 'Times New Roman' },
                horizontalAlignment: 'CENTER'
              }
            }
          ]
        });

        sheets.push({
          properties: {
            title: tabTitle,
            gridProperties: {
              frozenRowCount: 10
            }
          },
          data: [{
            startRow: 0,
            startColumn: 0,
            rowData
          }],
          merges: [
            { startRowIndex: 4, endRowIndex: 5, startColumnIndex: 0, endColumnIndex: 4 },
            { startRowIndex: 5, endRowIndex: 6, startColumnIndex: 0, endColumnIndex: 4 },
            { startRowIndex: 6, endRowIndex: 7, startColumnIndex: 0, endColumnIndex: 4 }
          ]
        });
      }
    }
  }

  return {
    properties: {
      title: spreadsheetTitle,
      locale: 'vi_VN',
      autoRecalc: 'ON_CHANGE'
    },
    sheets
  };
}

/**
 * Requests Google OAuth token with spreadsheets scope and creates a native Google Spreadsheet.
 */
export async function exportToGoogleSheets(
  templateType: 'S1a' | 'S2a',
  entries: BookEntry[],
  businessInfo: BusinessExportInfo,
  options: ExportOptions = {},
  selectedDatesOrMonths?: string[]
): Promise<{ success: boolean; spreadsheetUrl: string; spreadsheetId: string }> {
  let accessToken = inMemoryGoogleAccessToken;

  if (!accessToken) {
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope(GOOGLE_SHEETS_MINIMUM_SCOPE);
      provider.setCustomParameters({ prompt: 'select_account' });

      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential && credential.accessToken) {
        accessToken = credential.accessToken;
        inMemoryGoogleAccessToken = accessToken;
      }
    } catch (authErr: any) {
      console.warn('Google authorization error:', authErr);
      if (authErr.code === 'auth/popup-closed-by-user') {
        throw new Error('Cửa sổ xác thực Google đã bị đóng. Bạn có thể thử lại hoặc tải tệp XLSX.');
      }
      if (authErr.code === 'auth/popup-blocked') {
        throw new Error('Trình duyệt đang chặn cửa sổ đăng nhập Google. Vui lòng cấp quyền mở pop-up hoặc tải tệp XLSX.');
      }
      throw new Error(`Chưa thể hoàn tất ủy quyền Google Sheets (${authErr.message || authErr.code || 'Chưa đăng nhập'}). Bạn có thể tải ngay tệp XLSX thay thế.`);
    }
  }

  if (!accessToken) {
    throw new Error('Không tìm thấy mã truy cập Google hợp lệ. Vui lòng tải tệp XLSX để tiếp tục.');
  }

  const payload = buildGoogleSheetsPayload(templateType, entries, businessInfo, options, selectedDatesOrMonths);

  const response = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    let errorDetail = '';
    try {
      const errJson = await response.json();
      errorDetail = errJson.error?.message || response.statusText;
    } catch {
      errorDetail = response.statusText;
    }

    if (response.status === 401) {
      inMemoryGoogleAccessToken = null; // reset stale token
      throw new Error('Mã ủy quyền Google đã hết hạn. Vui lòng bấm tạo lại hoặc tải tệp XLSX.');
    }
    if (response.status === 403) {
      throw new Error(`Google Sheets API chưa được cấp quyền hoặc bị giới hạn (${errorDetail}). Bạn có thể tải ngay tệp XLSX.`);
    }

    throw new Error(`Không thể tạo bảng tính Google Sheets (mã ${response.status}): ${errorDetail}. Vui lòng tải tệp XLSX.`);
  }

  const data = await response.json();
  const spreadsheetId = data.spreadsheetId;
  const spreadsheetUrl = data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

  if (!spreadsheetId || !spreadsheetUrl) {
    throw new Error('Google Sheets API phản hồi nhưng không cung cấp đường dẫn tệp hợp lệ.');
  }

  return {
    success: true,
    spreadsheetId,
    spreadsheetUrl
  };
}
