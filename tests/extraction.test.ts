import { describe, it } from 'node:test';
import assert from 'node:assert';
import { checkStatement, hasValidTaxCodeChecksum, inferDirections, parseAmountInWords, statesPurpose } from '../src/utils/crossChecks';
import { buildExtractionParts, describeOwner, normalizeExtraction } from '../src/server/extraction';
import { estimateCost, generateJson } from '../src/server/gemini';
import { alignRows, percentile, scoreDocument } from '../evals/score';

const owner = { businessName: 'Hộ kinh doanh Trà Mây Chiều', ownerFullName: 'Lâm Thị Hạ Vy', taxCode: '9993849064' };
const single = (tx: object, rest: object = {}) =>
  normalizeExtraction({ documentKind: 'single_document', transactions: [{ transactionDate: '2026-06-05', documentNumber: 'HD1', description: 'Mua trà', direction: 'debit', amount: 1200000, transactionType: 'Chi phí', paymentMethod: 'Tiền mặt', ...tx }], ...rest }, owner);

describe('Đối chiếu số liệu', () => {
  it('đọc số tiền viết bằng chữ', () => {
    const cases: Array<[string, number | null]> = [
      ['Một triệu hai trăm nghìn đồng', 1_200_000],
      ['Năm triệu không trăm hai mươi lăm nghìn đồng', 5_025_000],
      ['Mười lăm nghìn đồng chẵn', 15_000],
      ['Hai mươi mốt triệu một trăm linh tư nghìn', 21_104_000],
      ['Một tỷ hai trăm triệu đồng Việt Nam', 1_200_000_000],
      ['Sáu triệu tám trăm mười nghìn đồng', 6_810_000],
      ['không rõ chữ', null],
      ['', null],
    ];
    for (const [text, expected] of cases) assert.strictEqual(parseAmountInWords(text), expected, text);
  });

  it('phát hiện mã số thuế đọc sai một chữ số', () => {
    assert.strictEqual(hasValidTaxCodeChecksum('9987573107'), true);
    assert.strictEqual(hasValidTaxCodeChecksum('9987573107-001'), true);
    assert.strictEqual(hasValidTaxCodeChecksum('9981573107'), false);
    assert.strictEqual(hasValidTaxCodeChecksum('998757310'), false);
    assert.strictEqual(hasValidTaxCodeChecksum('079200001234'), null);
  });

  it('chỉ ra dòng sao kê sai số tiền và sao kê thiếu dòng', () => {
    const rows = [
      { direction: 'credit' as const, amount: 500, balanceAfter: 1500 },
      { direction: 'debit' as const, amount: 900, balanceAfter: 1300 },
      { direction: 'debit' as const, amount: 300, balanceAfter: 1000 },
    ];
    assert.deepStrictEqual(checkStatement(rows, 1000, 1000), { perRow: [true, false, true], complete: false });
    rows[1].amount = 200;
    assert.deepStrictEqual(checkStatement(rows, 1000, 1000), { perRow: [true, true, true], complete: true });
    assert.strictEqual(checkStatement(rows.slice(0, 2), 1000, 1000).complete, false);
    assert.strictEqual(checkStatement(rows, null, 1000).complete, null);
  });
});

describe('Diễn giải sao kê', () => {
  it('phân biệt khoản có lý do với chuyển tiền chung chung', () => {
    for (const text of ['Thanh toan don hang DH120', 'Tiền điện tháng 5', 'Phi SMS Banking', 'Trả lương nhân viên']) assert.ok(statesPurpose(text), text);
    for (const text of ['TRAN GIA BACH chuyen tien', 'MBVCB.123.CT tu 99', 'Rut tien ATM', 'Chuyen tien cho LUONG HAI DANG', 'nop tien mat vao tai khoan', '']) assert.ok(!statesPurpose(text), text);
  });

  it('không tự coi khoản chuyển đến là doanh thu', () => {
    const r = normalizeExtraction({ documentKind: 'bank_statement', transactions: [{ transactionDate: '2026-06-05', documentNumber: 'A', description: 'HO MINH CHAU chuyen tien', direction: 'credit', amount: 500, transactionType: 'Doanh thu' }] });
    assert.strictEqual(r.candidates[0].transactionType, '');
    assert.ok(r.candidates[0].fieldConfidence.transactionType < 80);
  });

  it('hóa đơn trả bằng chuyển khoản vẫn giữ loại giao dịch', () => {
    assert.strictEqual(single({ description: 'Gỗ thông xẻ 2m, Sơn lót gỗ', paymentMethod: 'Chuyển khoản' }).transactionType, 'Chi phí');
    assert.strictEqual(single({ description: 'chuyen khoan', paymentMethod: 'Chuyển khoản' }).transactionType, '');
  });

  it('suy ra chiều tiền từ số dư, không đoán khi số dư không khớp', () => {
    const rows = [{ direction: 'unknown' as const, amount: 500, balanceAfter: 1500 }, { direction: 'unknown' as const, amount: 200, balanceAfter: 1300 }, { direction: 'unknown' as const, amount: 5, balanceAfter: 9999 }];
    assert.deepStrictEqual(inferDirections(rows, 1000).map((r) => r.direction), ['credit', 'debit', 'unknown']);
  });
});

describe('Chuẩn hóa kết quả của mô hình', () => {
  it('tin số tiền khớp phần bằng chữ, nhắc khi lệch', () => {
    const ok = single({ amountInWords: 'Một triệu hai trăm nghìn đồng' });
    assert.strictEqual(ok.fieldConfidence.amount, 98);
    assert.deepStrictEqual(ok.warnings, []);
    const wrong = single({ amountInWords: 'Hai triệu một trăm nghìn đồng' });
    assert.ok(wrong.fieldConfidence.amount < 80);
    assert.strictEqual(wrong.warnings.length, 1);
  });

  it('nhắc khi lấy nhầm tiền trước thuế', () => {
    assert.ok(single({}, { subtotal: 1200000, vatAmount: 120000 }).fieldConfidence.amount < 80);
    assert.strictEqual(single({ amount: 1320000 }, { subtotal: 1200000, vatAmount: 120000 }).fieldConfidence.amount, 98);
  });

  it('không ghi chính chủ sổ vào ô đối tác', () => {
    const r = single({ partnerName: 'HỘ KINH DOANH TRÀ MÂY CHIỀU', partnerTaxCode: '9993849064' });
    assert.strictEqual(r.partnerName, '');
    assert.strictEqual(r.partnerTaxCode, '');
  });

  it('bỏ loại giao dịch trái với chiều tiền', () => {
    const r = single({ direction: 'credit' });
    assert.strictEqual(r.transactionType, '');
    assert.match(r.warnings[0], /chiều tiền/);
  });

  it('giữ loại giao dịch do mô hình đọc dù diễn giải không dấu', () => {
    const r = normalizeExtraction({
      documentKind: 'bank_statement', openingBalance: 1000, closingBalance: 700,
      transactions: [{ transactionDate: '05/06/2026', documentNumber: 'A1', description: 'Thanh toan tien hang cho CONG TY X', direction: 'debit', amount: 300, balanceAfter: 700, transactionType: 'Chi phí', paymentMethod: '' }],
    });
    assert.strictEqual(r.candidates[0].transactionType, 'Chi phí');
    assert.strictEqual(r.candidates[0].paymentMethod, 'Chuyển khoản');
    assert.strictEqual(r.candidates[0].transactionDate, '2026-06-05');
    assert.deepStrictEqual(r.extractionWarnings, []);
  });

  it('cảnh báo khi bảng kê thiếu dòng', () => {
    const row = { transactionDate: '2026-06-05', documentNumber: 'BH1', description: 'Bánh', direction: 'credit', amount: 100, transactionType: 'Doanh thu', paymentMethod: '' };
    const r = normalizeExtraction({ documentKind: 'transaction_list', listTotal: 300, transactions: [row, row] });
    assert.strictEqual(r.extractionWarnings.length, 1);
    assert.ok(r.candidates.every((c) => c.fieldConfidence.amount < 80));
  });

  it('không để lọt ngày không có trên lịch, không lỗi khi mô hình trả về rỗng', () => {
    assert.strictEqual(single({ transactionDate: '31/02/2026' }).transactionDate, '');
    assert.strictEqual(normalizeExtraction({}).candidates.length, 1);
    assert.strictEqual(normalizeExtraction(null).amount, 0);
  });

  it('đưa thông tin chủ sổ vào yêu cầu, cắt chuỗi quá dài', () => {
    assert.match(describeOwner(owner), /9993849064/);
    assert.match(describeOwner({}), /Chưa biết chủ sổ/);
    assert.ok(describeOwner({ businessName: 'x'.repeat(5000) }).length < 300);
    assert.strictEqual(buildExtractionParts({ text: 'abc' }, owner).length, 3);
  });
});

describe('Gọi mô hình', () => {
  const fakeAi = (replies: any[]) => {
    const calls: any[] = [];
    const ai: any = { models: { generateContent: async (req: any) => { calls.push(req); const r = replies.shift(); if (r instanceof Error) throw r; return r; } } };
    return { ai, calls };
  };
  const ok = { text: '{"a":1}', usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 100 } };
  const base = { model: 'gemini-3.5-flash-lite', parts: [], schema: {}, backoffMs: () => 0 };

  it('thử lại khi quá tải và ghi số token, chi phí', async () => {
    const { ai, calls } = fakeAi([Object.assign(new Error('busy'), { status: 503 }), ok]);
    const { parsed, usage } = await generateJson({ ai, ...base });
    assert.deepStrictEqual(parsed, { a: 1 });
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(usage.attempts, 2);
    assert.strictEqual(usage.outputTokens, 200);
    assert.ok(Math.abs(usage.costUsd! - 0.0008) < 1e-9);
  });

  it('không thử lại khi khóa sai, và dừng sau số lần cho phép', async () => {
    const denied = fakeAi([Object.assign(new Error('key'), { status: 403 }), ok]);
    await assert.rejects(generateJson({ ai: denied.ai, ...base }), /key/);
    assert.strictEqual(denied.calls.length, 1);
    const busy = fakeAi([1, 2, 3].map(() => Object.assign(new Error('busy'), { status: 429 })));
    await assert.rejects(generateJson({ ai: busy.ai, ...base }), /busy/);
    assert.strictEqual(busy.calls.length, 2);
  });

  it('không bịa chi phí cho mô hình chưa có giá', () => {
    assert.strictEqual(estimateCost('mo-hinh-la', 1000, 1000), null);
  });
});

describe('Chấm điểm bộ thử nghiệm', () => {
  const row = (n: number, extra: object = {}) => ({ transactionDate: '2026-06-05', documentNumber: `A${n}`, amount: n * 1000, ...extra });

  it('ghép đúng dòng khi mô hình bỏ sót và thêm dòng', () => {
    assert.deepStrictEqual(alignRows([row(1), row(2), row(3)], [row(1), row(3), row(9)]), [0, null, 1]);
  });

  it('dòng thiếu bị tính sai mọi trường, sai mà báo tin cậy được đếm riêng', () => {
    const s = scoreDocument(
      { documentKind: 'bank_statement', transactions: [row(1), row(2)] },
      { documentKind: 'bank_statement', candidates: [{ ...row(1), transactionDate: '2026-05-06', fieldConfidence: { transactionDate: 85, documentNumber: 85, amount: 98 } }] }
    );
    assert.strictEqual(s.matchedRows, 1);
    assert.deepStrictEqual(s.fields.amount, { correct: 1, total: 2 });
    assert.strictEqual(s.errors.length, 4);
    assert.strictEqual(s.errors.filter((e) => e.silent).length, 1);
    assert.strictEqual(s.allCorrect, false);
  });

  it('bỏ qua dấu và hoa thường ở tên, không bỏ qua ở số tiền', () => {
    const label = { documentKind: 'single_document', transactions: [{ partnerName: 'Trịnh Gia Bách', amount: 1000, documentNumber: 'PT-01' }] };
    const good = scoreDocument(label, { documentKind: 'single_document', candidates: [{ partnerName: 'TRINH GIA BACH', amount: 1000, documentNumber: 'pt01' }] });
    assert.strictEqual(good.errors.length, 0);
    const bad = scoreDocument(label, { documentKind: 'single_document', candidates: [{ partnerName: 'Trịnh Gia Bách', amount: 1001, documentNumber: 'PT-01' }] });
    assert.strictEqual(bad.errors.length, 1);
  });

  it('phân vị', () => {
    assert.strictEqual(percentile([5, 1, 3], 50), 3);
    assert.strictEqual(percentile([5, 1, 3], 95), 5);
    assert.strictEqual(percentile([], 50), 0);
  });
});
