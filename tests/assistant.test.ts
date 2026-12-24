import { describe, it } from 'node:test';
import assert from 'node:assert';
import { buildSampleWorkspace } from '../src/data/sampleWorkspace';
import { parseContents, resolveCitations, runAssistant } from '../src/server/assistant';
import { SERVER_TOOL } from '../src/server/toolDefinitions';
import { PASSAGES, searchRegulations } from '../src/server/retrieval';
import { askAssistant, trimHistory } from '../src/services/assistantClient';
import { runLedgerTool } from '../src/services/assistantTools';

const sample = buildSampleWorkspace(new Date(2026, 11, 24));
const context = { entries: sample.bookEntries, profile: sample.profile! };
const tool = (name: string, args: object) => runLedgerTool(name, args, context);
const say = (text: string) => ({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] });
const call = (name: string, args: object) => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name, args }, thoughtSignature: 'sig' }] } }] });
const fakeAi = (replies: any[]) => {
  const requests: any[] = [];
  return { requests, ai: { models: { generateContent: async (req: any) => { requests.push(structuredClone({ contents: req.contents })); return replies.shift(); } } } as any };
};

describe('Tìm quy định', () => {
  it('mã đoạn không trùng và đoạn nào cũng có nguồn', () => {
    assert.strictEqual(new Set(PASSAGES.map((p) => p.id)).size, PASSAGES.length);
    assert.ok(PASSAGES.every((p) => p.text.length > 40 && p.url.startsWith('https://')));
  });

  it('đưa đúng đoạn lên đầu, gõ không dấu cũng được', () => {
    const top = (q: string) => searchRegulations(q)[0]?.id;
    assert.strictEqual(top('phải giữ sổ sách bao lâu'), 'tt152-d3-k2');
    assert.strictEqual(top('khi nao phai dung hoa don dien tu'), 'hoa-don-dien-tu');
    assert.strictEqual(top('cách tính đơn giá xuất kho'), 'tt152-d6-k2.2.3');
    assert.strictEqual(top('thông tư 88 còn hiệu lực không'), 'tt152-d8');
    assert.deepStrictEqual(searchRegulations('???'), []);
  });
});

describe('Công cụ tra sổ', () => {
  it('tổng hợp chỉ tính chứng từ đã ghi sổ', () => {
    const entries = [
      { ...sample.bookEntries[0], id: 'a', transactionDate: '2026-02-01', transactionType: 'Doanh thu' as const, amount: 100, status: 'confirmed' as const },
      { ...sample.bookEntries[0], id: 'b', transactionDate: '2026-02-02', transactionType: 'Doanh thu' as const, amount: 999, status: 'draft' as const },
      { ...sample.bookEntries[0], id: 'c', transactionDate: '2026-03-01', transactionType: 'Chi phí' as const, amount: 40, status: 'confirmed' as const },
    ];
    const { result } = runLedgerTool('get_ledger_summary', { from: '2026-01-01', to: '2026-12-31' }, { ...context, entries });
    assert.strictEqual(result.revenue, 100);
    assert.strictEqual(result.expense, 40);
    assert.strictEqual(result.draftsNotCounted, 1);
    assert.ok(tool('get_ledger_summary', { from: '2026-13-01', to: 'x' }).result.error);
  });

  it('tìm chứng từ không phân biệt dấu, tổng tiền tính cả dòng không hiển thị', () => {
    const { result } = tool('find_entries', { text: 'chu nha', type: 'Chi phí' });
    assert.strictEqual(result.matched, 12);
    assert.strictEqual(result.totalAmount, 12 * 14_500_000);
  });

  it('ước tính thuế cho doanh thu giả định', () => {
    const r: any = tool('estimate_tax', { year: 2026, revenue: 2_000_000_000, category: 'goods_distribution' }).result;
    assert.strictEqual(r.byRevenueMethod.totalDue, 23_500_000);
    const big: any = tool('estimate_tax', { year: 2026, revenue: 5e9, expense: 4e9, category: 'goods_distribution' }).result;
    assert.strictEqual(typeof big.byRevenueMethod, 'string');
    assert.strictEqual(big.byIncomeMethod.pitDue, 119_000_000);
    assert.ok(tool('estimate_tax', { year: 2024 }).result.error);
  });

  it('soạn nháp nhưng không ghi sổ, từ chối khi thiếu thông tin', () => {
    const before = context.entries.length;
    const ok = tool('draft_entry', { transactionDate: '2026-12-05', description: 'Mua đường', transactionType: 'Chi phí', amount: 240000 });
    assert.strictEqual(ok.draft?.amount, 240000);
    assert.strictEqual(ok.draft?.paymentMethod, '');
    assert.strictEqual(context.entries.length, before);
    const bad = tool('draft_entry', { transactionDate: '2026-02-30', description: 'x', transactionType: 'Chi phí', amount: -1 });
    assert.strictEqual(bad.draft, undefined);
    assert.match(String(bad.result.error), /ngày, số tiền/);
  });
});

describe('Vòng lặp của trợ lý', () => {
  it('tra quy định trên máy chủ rồi trả lời kèm nguồn', async () => {
    const { ai, requests } = fakeAi([call(SERVER_TOOL, { query: 'thời hạn lưu trữ tài liệu kế toán' }), say('Tối thiểu 5 năm [tt152-d3-k2]. Bịa [tt152-d99].')]);
    const turn = await runAssistant({ ai, model: 'm', contents: [{ role: 'user', parts: [{ text: 'lưu mấy năm' }] }], today: '2026-12-24' });
    assert.strictEqual(turn.text, 'Tối thiểu 5 năm [1]. Bịa.');
    assert.deepStrictEqual(turn.citations.map((c) => c.id), ['tt152-d3-k2']);
    assert.strictEqual(requests[1].contents[1].parts[0].thoughtSignature, 'sig');
    assert.strictEqual(requests[1].contents.length, 3);
  });

  it('không nhận nguồn mà mô hình chưa từng đọc', () => {
    assert.deepStrictEqual(resolveCitations('Đúng [tt152-d1]', []).citations, []);
    assert.strictEqual(resolveCitations('Thuế 5.000 đ [estimate_tax]. Mục [1].', []).text, 'Thuế 5.000 đ. Mục [1].');
  });

  it('công cụ tra sổ chạy phía trình duyệt, máy chủ chỉ nhận kết quả', async () => {
    const { ai, requests } = fakeAi([call('find_entries', { text: 'chủ nhà' }), say('Tổng 174.000.000 đ.')]);
    const send = async (body: any) => {
      assert.ok(!JSON.stringify(body).includes('bookEntries'));
      return runAssistant({ ai, model: 'm', ...body });
    };
    const { answer, history } = await askAssistant('trả chủ nhà bao nhiêu', [], context, '2026-12-24', send);
    assert.deepStrictEqual(answer.toolsUsed, ['find_entries']);
    assert.strictEqual(requests[1].contents[2].parts[0].functionResponse.response.totalAmount, 174_000_000);
    assert.strictEqual(history.length, 4);
  });

  it('dừng khi mô hình gọi công cụ mãi không xong', async () => {
    const { ai } = fakeAi(Array.from({ length: 9 }, () => call(SERVER_TOOL, { query: 'thuế' })));
    await assert.rejects(runAssistant({ ai, model: 'm', contents: [{ role: 'user', parts: [{ text: 'a' }] }], today: '2026-12-24' }), /quá nhiều/);
  });

  it('kiểm tra lịch sử gửi lên và cắt đúng ở đầu một câu hỏi', () => {
    const q = (n: number) => ({ role: 'user', parts: [{ text: `câu ${n}` }] });
    assert.ok(parseContents([q(1)]));
    assert.strictEqual(parseContents([]), null);
    assert.strictEqual(parseContents([{ role: 'system', parts: [{ text: 'x' }] }]), null);
    assert.strictEqual(parseContents([{ role: 'user', parts: [{ inlineData: { data: 'x' } }] }]), null);
    assert.strictEqual(parseContents([{ role: 'user', parts: [{ text: 'x'.repeat(200_000) }] }]), null);
    const long = Array.from({ length: 20 }, (_, i) => [q(i), { role: 'model', parts: [{ text: 'ok' }] }]).flat();
    const kept = trimHistory(long);
    assert.strictEqual(kept.length, 16);
    assert.strictEqual(kept[0].parts![0].text, 'câu 12');
  });
});

describe('Quyền dùng AI', () => {
  it('chưa đăng nhập thì bị từ chối; ALLOW_LOCAL_AI không có tác dụng ở production', async () => {
    const { app } = await import('../server');
    const server = app.listen(0);
    const { port } = server.address() as any;
    const saved = { local: process.env.ALLOW_LOCAL_AI, env: process.env.NODE_ENV, key: process.env.GEMINI_API_KEY };
    const ask = () => fetch(`http://127.0.0.1:${port}/api/assistant`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"contents":[],"today":"2026-12-24"}' }).then((r) => r.status);
    const access = () => fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json()).then((j: any) => j.ai);
    try {
      process.env.GEMINI_API_KEY = 'khoa-gia';
      delete process.env.ALLOW_LOCAL_AI;
      assert.strictEqual(await ask(), 401);
      assert.strictEqual(await access(), 'login');
      process.env.ALLOW_LOCAL_AI = 'true';
      assert.strictEqual(await ask(), 400); // qua bước đăng nhập, dừng ở kiểm tra nội dung
      assert.strictEqual(await access(), 'open');
      process.env.NODE_ENV = 'production';
      assert.strictEqual(await ask(), 401);
      assert.strictEqual(await access(), 'login');
    } finally {
      process.env.NODE_ENV = saved.env;
      if (saved.local === undefined) delete process.env.ALLOW_LOCAL_AI; else process.env.ALLOW_LOCAL_AI = saved.local;
      if (saved.key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = saved.key;
      server.close();
    }
  });
});
