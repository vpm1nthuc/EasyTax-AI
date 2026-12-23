import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import * as XLSX from 'xlsx';
import { getUpcomingDeadlines } from '../src/data/legalRules';
import { buildSampleWorkspace } from '../src/data/sampleWorkspace';
import { DataService } from '../src/services/dataService';
import { LEDGER_TEMPLATES, buildLedgerWorkbook } from '../src/services/excelExportService';
import { LocalWorkspace } from '../src/services/localWorkspace';
import { BookEntry, InventoryMove } from '../src/types';
import { parseExcelTransactions, resolveDocumentMime } from '../src/utils/documentParser';
import { validateTaxCode } from '../src/utils/validation';
import { calculateHouseholdTax, calculateIncomeMethodPit, summarizeYear } from '../src/utils/taxEngine';

class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

const entry = (patch: Partial<BookEntry>): BookEntry => ({
  id: 'e1',
  transactionDate: '2026-08-02',
  documentNumber: 'HD001',
  description: 'Bán trà',
  transactionType: 'Doanh thu',
  paymentMethod: 'Chuyển khoản',
  amount: 1_000_000,
  partnerName: '',
  partnerTaxCode: '',
  status: 'confirmed',
  ...patch,
});

describe('Thuế hộ kinh doanh từ kỳ 2026', () => {
  it('không nộp thuế khi doanh thu đúng bằng 1 tỷ, có nộp khi vượt', () => {
    const at = calculateHouseholdTax({ goods_distribution: 1_000_000_000 }, 2026);
    assert.strictEqual(at.isTaxExempt, true);
    assert.strictEqual(at.isNearThreshold, true);
    assert.strictEqual(at.totalTaxDue, 0);
    const over = calculateHouseholdTax({ goods_distribution: 1_000_000_100 }, 2026);
    assert.strictEqual(over.isTaxExempt, false);
    assert.strictEqual(over.totalVat, 10_000_001);
  });

  it('GTGT tính trên toàn bộ, TNCN chỉ trên phần vượt, giảm 30% TNCN', () => {
    const tax = calculateHouseholdTax({ goods_distribution: 2_400_000_000 }, 2026);
    assert.strictEqual(tax.totalVat, 24_000_000);
    assert.strictEqual(tax.totalPit, 7_000_000);
    assert.strictEqual(tax.pitReductionAmount, 2_100_000);
    assert.strictEqual(tax.totalTaxDue, 28_900_000);
    assert.strictEqual(
      calculateHouseholdTax({ goods_distribution: 2_400_000_000 }, 2028).pitReductionAmount,
      0
    );
  });

  it('nhiều ngành: ngưỡng 1 tỷ trừ một lần, vào nhóm thuế suất TNCN cao nhất', () => {
    const tax = calculateHouseholdTax(
      { goods_distribution: 1_000_000_000, services_construction_no_materials: 600_000_000 },
      2026
    );
    assert.strictEqual(tax.totalVat, 10_000_000 + 30_000_000);
    assert.strictEqual(tax.totalPit, 3_000_000); // còn 600 triệu hàng hóa x 0,5%
  });

  it('trên 3 tỷ phải tính TNCN trên thu nhập', () => {
    const tax = calculateHouseholdTax({ goods_distribution: 3_000_000_001 }, 2026);
    assert.strictEqual(tax.requiresIncomeMethod, true);
    assert.strictEqual(tax.totalPit, 0);
    const income = calculateIncomeMethodPit(4_000_000_000, 3_500_000_000, 2026);
    assert.strictEqual(income.rate, 17);
    assert.strictEqual(income.pit, 85_000_000);
    assert.strictEqual(income.pitDue, 59_500_000);
    assert.strictEqual(calculateIncomeMethodPit(2_000_000_000, 2_500_000_000, 2026).pit, 0);
    assert.strictEqual(calculateIncomeMethodPit(11_000_000_000, 10_000_000_000, 2026).reduction, 0);
  });

  it('chỉ cộng chứng từ đã ghi sổ trong năm', () => {
    const { revenueByCategory, expense } = summarizeYear(
      [
        entry({}),
        entry({ id: 'e2', status: 'draft' }),
        entry({ id: 'e3', transactionDate: '2025-12-31' }),
        entry({ id: 'e4', transactionType: 'Chi phí', amount: 300_000 }),
      ],
      2026,
      'other_activities'
    );
    assert.deepStrictEqual(revenueByCategory, { other_activities: 1_000_000 });
    assert.strictEqual(expense, 300_000);
  });

  it('hạn nộp luôn ở tương lai và đúng kỳ', () => {
    const dec = getUpcomingDeadlines(new Date(2026, 11, 23));
    assert.strictEqual(dec.find((t) => t.id === 'quarterly')?.period, 'Quý 4/2026');
    assert.strictEqual(dec.find((t) => t.id === 'quarterly')?.dueDate, '31/01/2027');
    const may = getUpcomingDeadlines(new Date(2026, 4, 1));
    assert.strictEqual(may[0].period, 'Quý 2/2026');
    assert.strictEqual(may[0].dueDate, '31/07/2026');
    const lastDay = getUpcomingDeadlines(new Date(2026, 9, 31, 15));
    assert.strictEqual(lastDay[0].dueDate, '31/10/2026');
    assert.strictEqual(lastDay[0].status, 'urgent');
  });

  it('nhận số định danh cá nhân 12 chữ số làm mã số thuế', () => {
    assert.strictEqual(validateTaxCode('012345678901').isValid, true);
    assert.strictEqual(validateTaxCode('01234567890').isValid, false);
  });
});

describe('Đọc sao kê', () => {
  const rows = [
    ['NGÂN HÀNG TMCP NGOẠI THƯƠNG VIỆT NAM', '', '', '', '', ''],
    ['SỐ TÀI KHOẢN: 0011009876543', '', '', '', '', ''],
    ['DÒNG TIỀN CHI TIẾT THÁNG 08/2026', '', '', '', '', ''],
    ['Số dư đầu kỳ: 50.000.000', '', '', '', '', ''],
    ['Ngày GD', 'Số chứng từ', 'Nội dung giao dịch', 'Ghi nợ (Tiền ra)', 'Ghi có (Tiền vào)', 'Số dư'],
    ['02/08/2026', 'FT26001', 'Bán hàng 20 set chè', '', '5.600.000', '55.600.000'],
    ['05/08/2026', 'FT26002', 'Thanh toán tiền điện tháng 7', '1.200.000', '', '54.400.000'],
    ['10/08/2026', 'FT26003', 'Nguyen Van B chuyen khoan', '', '3.000.000', '57.400.000'],
    ['Tổng phát sinh', '', '', '1.200.000', '8.600.000', ''],
    ['Người lập biểu: Kế toán', '', '', '', '', ''],
  ];

  it('XLSX nhiều dòng tiêu đề: bỏ dòng tổng, đúng chiều tiền', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'SaoKe');
    const result = parseExcelTransactions(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
    assert.strictEqual(result.statementMetadata?.accountNumber, '0011009876543');
    assert.deepStrictEqual(
      result.candidates.map((c) => [c.transactionDate, c.amount, c.direction, c.transactionType]),
      [
        ['2026-08-02', 5_600_000, 'credit', 'Doanh thu'],
        ['2026-08-05', 1_200_000, 'debit', 'Chi phí'],
        ['2026-08-10', 3_000_000, 'credit', ''],
      ]
    );
  });

  it('CSV tiếng Việt: giữ ngày/tháng, không coi tiền ra là doanh thu', () => {
    const csv = fs.readFileSync(new URL('../public/sao-ke-mau.csv', import.meta.url));
    const { candidates } = parseExcelTransactions(csv);
    assert.deepStrictEqual(
      candidates.map((c) => [c.transactionDate, c.amount, c.direction, c.transactionType]),
      [
        ['2026-08-02', 5_600_000, 'credit', 'Doanh thu'],
        ['2026-08-05', 1_200_000, 'debit', 'Chi phí'],
        ['2026-08-07', 3_400_000, 'debit', 'Chi phí'],
        ['2026-08-10', 3_000_000, 'credit', ''],
      ]
    );
    assert.strictEqual(candidates[0].description, 'Bán hàng: 20 hộp trà sen');
  });

  it('PDF không bị gửi đi như ảnh JPEG khi thiếu loại tệp', () => {
    assert.strictEqual(resolveDocumentMime(undefined, 'hoa-don.PDF'), 'application/pdf');
    assert.strictEqual(resolveDocumentMime('', 'anh.png'), 'image/png');
    assert.strictEqual(resolveDocumentMime('image/jpeg', 'anh.jpg'), 'image/jpeg');
  });
});

describe('Sổ lưu trên trình duyệt', () => {
  let storage: Storage;
  let service: DataService;
  const move = (patch: Partial<InventoryMove>): InventoryMove => ({
    id: '',
    date: '2026-08-02',
    type: 'out',
    materialId: 'tra',
    materialName: 'Trà',
    unit: 'Kg',
    quantity: 2,
    relatedDocumentId: 'HD001',
    ...patch,
  });

  beforeEach(() => {
    storage = new MemoryStorage() as unknown as Storage;
    service = new DataService();
    service.openLocalWorkspace(LocalWorkspace.create(storage));
  });

  it('còn nguyên sau khi mở lại', async () => {
    await service.saveProfile({
      businessName: 'Hộ A',
      taxCode: '0101234567',
      ownerFullName: 'A',
      businessAddress: 'TP.HCM',
      industry: 'Bán lẻ',
    });
    await service.saveBookEntry(entry({}));
    const reopened = new DataService();
    reopened.openLocalWorkspace(LocalWorkspace.open(storage));
    assert.strictEqual((await reopened.loadProfile())?.businessName, 'Hộ A');
    assert.strictEqual((await reopened.loadBookEntries()).length, 1);
  });

  it('sổ lưu dưới tên cũ được chuyển sang khóa mới', async () => {
    await service.saveBookEntry(entry({}));
    const saved = storage.getItem('ledgerstead:workspace')!;
    storage.clear();
    storage.setItem('kede-ai:workspace', saved);
    assert.ok(LocalWorkspace.exists(storage));
    const reopened = new DataService();
    reopened.openLocalWorkspace(LocalWorkspace.open(storage));
    assert.strictEqual((await reopened.loadBookEntries()).length, 1);
    assert.strictEqual(storage.getItem('kede-ai:workspace'), null);
    LocalWorkspace.remove(storage);
    assert.strictEqual(LocalWorkspace.exists(storage), false);
  });

  it('sửa chứng từ không trừ kho hai lần, xóa thì hoàn kho', async () => {
    await service.saveBookEntry(entry({}), [move({})]);
    await service.saveBookEntry(entry({ documentNumber: 'HD001B' }), [move({ quantity: 3 })]);
    assert.deepStrictEqual((await service.loadInventoryMoves()).map((m) => m.quantity), [3]);
    await service.deleteBookEntry('e1');
    assert.strictEqual((await service.loadInventoryMoves()).length, 0);
    assert.strictEqual((await service.loadBookEntries()).length, 0);
  });

  it('bản nháp và chứng từ không hợp lệ không động đến kho', async () => {
    await service.saveBookEntry(entry({ status: 'draft' }), [move({})]);
    await assert.rejects(service.saveBookEntry(entry({ id: 'e2', amount: 0 }), [move({})]));
    assert.strictEqual((await service.loadInventoryMoves()).length, 0);
    assert.strictEqual((await service.loadBookEntries()).length, 1);
  });

  it('phiếu kho nhập tay không bị xóa theo chứng từ trùng số', async () => {
    await service.addInventoryMove(move({ id: 'move_123' }));
    await service.saveBookEntry(entry({}));
    await service.deleteBookEntry('e1');
    assert.strictEqual((await service.loadInventoryMoves()).length, 1);
  });

  it('báo trùng với chứng từ khác, không báo trùng với chính nó', async () => {
    await service.saveBookEntry(entry({}));
    assert.strictEqual((await service.checkDuplicateEntry(entry({ id: 'khac' }))).isDuplicate, true);
    assert.strictEqual((await service.checkDuplicateEntry(entry({}))).isDuplicate, false);
  });

  it('báo lỗi và giữ dữ liệu cũ khi trình duyệt hết chỗ', async () => {
    await service.saveBookEntry(entry({}));
    storage.setItem = () => { throw new Error('QuotaExceededError'); };
    await assert.rejects(service.saveBookEntry(entry({ id: 'e2' })), /không lưu được/);
    assert.strictEqual((await service.loadBookEntries()).length, 1);
  });
});

describe('Xuất Excel theo Thông tư 152/2025/TT-BTC', () => {
  const { profile, bookEntries } = buildSampleWorkspace(new Date(2026, 11, 23));
  const template = (code: string) => LEDGER_TEMPLATES.find((t) => t.code === code)!;
  const cells = async (code: string, quarter?: 1) => {
    const built = await buildLedgerWorkbook(template(code), profile!, bookEntries, { year: 2026, quarter });
    // Đọc lại từ tệp thật để chắc chắn tệp mở được.
    const file = XLSX.read(await built.workbook.xlsx.writeBuffer(), { type: 'array' });
    const rows: any[][] = XLSX.utils.sheet_to_json(file.Sheets[code], { header: 1, defval: '' });
    const amountOf = (label: string) => rows.find((r) => r.some((c) => String(c).startsWith(label)))?.at(-1);
    return { ...built, rows, amountOf, all: rows.flat().join('|') };
  };

  it('S2a: đủ tên hộ, nhóm ngành, dòng thuế khớp công thức', async () => {
    const s2a = await cells('S2a-HKD');
    const { revenueByCategory } = summarizeYear(bookEntries, 2026, 'goods_distribution');
    const tax = calculateHouseholdTax(revenueByCategory, 2026);
    assert.ok(tax.totalPit > 0, 'dữ liệu mẫu phải vượt ngưỡng để thử được phần thuế');
    assert.ok(s2a.all.includes('Tiệm Trà Mẫu'));
    assert.ok(s2a.all.includes('Mẫu số S2a-HKD'));
    assert.ok(s2a.all.includes('152/2025/TT-BTC'));
    assert.ok(!s2a.all.includes('Thuê mặt bằng'), 'S2a chỉ ghi doanh thu');
    assert.strictEqual(s2a.amountOf('Tổng số thuế GTGT'), tax.totalVat);
    assert.strictEqual(s2a.amountOf('Tổng số thuế TNCN'), tax.totalPit);
    assert.strictEqual(s2a.fileName, 'S2a-HKD_0000000000_2026.xlsx');
  });

  it('S2a theo quý để trống dòng thuế', async () => {
    const quarter = await cells('S2a-HKD', 1);
    assert.strictEqual(quarter.rowCount, 6);
    assert.strictEqual(quarter.amountOf('Tổng số thuế GTGT'), '');
  });

  it('S1a chỉ có doanh thu; S2c có chênh lệch và thuế trên thu nhập', async () => {
    const revenue = bookEntries.filter((e) => e.transactionType === 'Doanh thu').reduce((s, e) => s + e.amount, 0);
    const expense = bookEntries.filter((e) => e.transactionType === 'Chi phí').reduce((s, e) => s + e.amount, 0);
    assert.strictEqual((await cells('S1a-HKD')).amountOf('Tổng cộng'), revenue);
    const s2c = await cells('S2c-HKD');
    assert.strictEqual(s2c.amountOf('2. Chi phí'), expense);
    assert.strictEqual(s2c.amountOf('3. Chênh lệch'), revenue - expense);
    assert.strictEqual(s2c.amountOf('4. Tổng số thuế'), Math.round((revenue - expense) * 0.15));
  });
});
