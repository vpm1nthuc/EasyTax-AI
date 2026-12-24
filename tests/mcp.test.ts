import { after, before, describe, it } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { buildSampleWorkspace } from '../src/data/sampleWorkspace';
import { parseLedger, serializeLedger } from '../src/services/ledgerFile';

const sample = buildSampleWorkspace(new Date(2026, 11, 24));

/** Chạy máy chủ thật trong tiến trình riêng, như Claude Desktop vẫn làm. */
async function connect(env: Record<string, string> = {}, args: string[] = []) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ['--import', 'tsx', 'src/mcp/main.ts', ...args], env: { ...(process.env as Record<string, string>), ...env }, stderr: 'ignore' }));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r: any = await client.callTool({ name, arguments: args });
    const text: string = r.content[0].text;
    return { isError: Boolean(r.isError), text, data: text.startsWith('{') ? JSON.parse(text) : null };
  };
  return { client, call };
}

describe('Tệp sổ', () => {
  it('đọc lại đúng chứng từ và không kèm thông tin định danh', () => {
    const profile = { ...sample.profile!, taxCode: '0312345678', ownerFullName: 'Chủ Hộ Bí Mật', businessAddress: '12 Đường Kín' };
    const json = serializeLedger(profile, [{ ...sample.bookEntries[0], partnerTaxCode: '0398765432' }]);
    for (const secret of ['0312345678', 'Bí Mật', 'Đường Kín', '0398765432']) assert.ok(!json.includes(secret), secret);
    const back = parseLedger(json);
    assert.strictEqual(back.entries[0].amount, sample.bookEntries[0].amount);
    assert.strictEqual(back.entries[0].taxCategory, sample.bookEntries[0].taxCategory);
    assert.strictEqual(back.profile.businessType, 'Bán hàng hóa');
  });

  it('từ chối tệp lạ, tệp hỏng thay vì tính thiếu', () => {
    assert.throws(() => parseLedger('{'), /JSON/);
    assert.throws(() => parseLedger('{"entries":[]}'), /không phải tệp sổ/);
    const broken = JSON.parse(serializeLedger(sample.profile!, sample.bookEntries));
    broken.entries[2].amount = '1.000.000';
    assert.throws(() => parseLedger(JSON.stringify(broken)), /Dòng 3/);
    assert.throws(() => parseLedger(JSON.stringify({ ...broken, version: 2 })), /phiên bản 2/);
  });
});

describe('Máy chủ MCP qua stdio', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ledgerstead-mcp-'));
  const file = path.join(dir, 'so.json');
  let withLedger: Awaited<ReturnType<typeof connect>>;
  let without: Awaited<ReturnType<typeof connect>>;
  before(async () => {
    writeFileSync(file, serializeLedger(sample.profile!, sample.bookEntries));
    [withLedger, without] = await Promise.all([connect({ LEDGER_FILE: file }), connect({ LEDGER_FILE: '' })]);
  });
  after(async () => {
    await Promise.all([withLedger?.client.close(), without?.client.close()]);
    rmSync(dir, { recursive: true, force: true });
  });

  it('chỉ đưa ra công cụ đọc, kèm JSON Schema chuẩn', async () => {
    const { tools } = await withLedger.client.listTools();
    assert.deepStrictEqual(tools.map((t) => t.name).sort(), ['estimate_tax', 'find_entries', 'get_ledger_summary', 'search_regulations']);
    assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true && t.inputSchema.type === 'object'));
    const year: any = tools.find((t) => t.name === 'estimate_tax')!.inputSchema.properties!.year;
    assert.strictEqual(year.type, 'integer');
  });

  it('tra sổ, tính thuế và tìm quy định', async () => {
    const summary = await withLedger.call('get_ledger_summary', { from: '2026-01-01', to: '2026-12-31' });
    const expected = sample.bookEntries.filter((e) => e.transactionType === 'Doanh thu' && e.status === 'confirmed').reduce((s, e) => s + e.amount, 0);
    assert.strictEqual(summary.data.revenue, expected);
    assert.ok(summary.data.ledgerExportedAt);
    assert.strictEqual((await withLedger.call('find_entries', { text: 'chu nha' })).data.matched, 12);
    assert.strictEqual((await withLedger.call('estimate_tax', { year: 2026 })).data.totalRevenue, expected);
    const rule = await withLedger.call('search_regulations', { query: 'phải giữ sổ sách bao lâu' });
    assert.strictEqual(rule.data.passages[0].id, 'tt152-d3-k2');
    assert.ok(rule.data.passages[0].url.startsWith('https://'));
  });

  it('tham số sai bị chặn trước khi tới công cụ', async () => {
    assert.ok((await withLedger.call('estimate_tax', { year: 'năm nay' })).isError);
    assert.ok((await withLedger.call('get_ledger_summary', { from: '2026-01-01' })).isError);
    assert.ok((await withLedger.call('get_ledger_summary', { from: '2026-13-01', to: '2026-12-31' })).isError);
  });

  it('chưa có sổ vẫn tra được quy định và tính thuế giả định', async () => {
    const missing = await without.call('get_ledger_summary', { from: '2026-01-01', to: '2026-12-31' });
    assert.ok(missing.isError && missing.text.includes('Tải sổ cho AI'));
    assert.ok((await without.call('estimate_tax', { year: 2026 })).isError);
    const r = await without.call('estimate_tax', { year: 2026, revenue: 2_000_000_000, category: 'goods_distribution' });
    assert.strictEqual(r.data.byRevenueMethod.totalDue, 23_500_000);
  });

  it('thay tệp sổ là có số mới ngay; tệp hỏng thì báo lỗi, máy chủ vẫn chạy', async () => {
    const one = sample.bookEntries.filter((e) => e.transactionType === 'Doanh thu').slice(0, 1);
    writeFileSync(file, serializeLedger(sample.profile!, one));
    const range = { from: '2026-01-01', to: '2026-12-31' };
    assert.strictEqual((await withLedger.call('get_ledger_summary', range)).data.revenue, one[0].amount);
    writeFileSync(file, 'hỏng');
    assert.ok((await withLedger.call('get_ledger_summary', range)).isError);
    writeFileSync(file, serializeLedger(sample.profile!, sample.bookEntries));
    assert.ok(!(await withLedger.call('get_ledger_summary', range)).isError);
  });
});
