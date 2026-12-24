/**
 * Chạy bộ chứng từ thử nghiệm qua Gemini rồi chấm điểm.
 *   npm run eval -- --variant v2 --split test --model gemini-3.5-flash-lite
 * Cần GEMINI_API_KEY trong .env. Kết quả thô được lưu ở evals/.cache nên chạy lại không gọi API lần nữa.
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import { AiUsage, generateJson } from '../src/server/gemini';
import * as v1 from './baseline/v1';
import * as v2 from '../src/server/extraction';
import { FIELDS, percentile, scoreDocument, summarize } from './score';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({
  options: {
    variant: { type: 'string', default: 'v2' },
    model: { type: 'string', default: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' },
    split: { type: 'string', default: 'dev' },
    concurrency: { type: 'string', default: '6' },
    rpm: { type: 'string', default: '12' },
    limit: { type: 'string' },
    errors: { type: 'boolean', default: false },
  },
});

const image = (id: string) => ({
  inlineData: { mimeType: 'image/jpeg', data: fs.readFileSync(path.join(ROOT, 'dataset', `${id}.jpg`)).toString('base64') },
});

const VARIANTS: Record<string, { schema: any; parts: (doc: any) => any[]; normalize: (raw: any, doc: any) => any }> = {
  v1: {
    schema: v1.EXTRACTION_SCHEMA,
    parts: (doc) => [
      { text: v1.EXTRACTION_PROMPT },
      image(doc.id),
      { text: 'Hãy phân tích tệp chứng từ đính kèm và trích xuất dữ liệu kế toán vào JSON theo đúng schema đã hướng dẫn.' },
      { text: v1.EXTRACTION_REMINDER },
    ],
    normalize: (raw) => v1.normalizeExtraction(raw),
  },
  v2: {
    schema: v2.EXTRACTION_SCHEMA,
    parts: (doc) => v2.buildExtractionParts({ mimeType: 'image/jpeg', base64: image(doc.id).inlineData.data }, doc.owner),
    normalize: (raw, doc) => v2.normalizeExtraction(raw, doc.owner),
  },
};
const variant = VARIANTS[args.variant!];
if (!variant) throw new Error(`Không có variant ${args.variant}`);

const labels: any[] = JSON.parse(fs.readFileSync(path.join(ROOT, 'dataset', 'labels.json'), 'utf8'))
  .filter((d: any) => args.split === 'all' || d.split === args.split)
  .slice(0, args.limit ? Number(args.limit) : undefined);

const cacheDir = path.join(ROOT, '.cache');
fs.mkdirSync(cacheDir, { recursive: true });
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

/** Giãn cách các lần gọi để không vượt giới hạn mỗi phút của gói miễn phí. */
let nextSlot = 0;
async function waitForSlot() {
  const at = Math.max(Date.now(), nextSlot);
  nextSlot = at + 60_000 / Number(args.rpm);
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, at - Date.now())));
}

async function extract(doc: any): Promise<{ parsed: any; usage: AiUsage }> {
  const parts = variant.parts(doc);
  const key = crypto.createHash('sha256').update(JSON.stringify([args.model, parts, variant.schema])).digest('hex').slice(0, 24);
  const file = path.join(cacheDir, `${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  await waitForSlot();
  const result = await generateJson({
    ai, model: args.model!, parts, schema: variant.schema, maxAttempts: 4, backoffMs: (n) => 15_000 * n,
  });
  fs.writeFileSync(file, JSON.stringify(result));
  return result;
}

const rows: any[] = new Array(labels.length);
let cursor = 0;
await Promise.all(
  Array.from({ length: Number(args.concurrency) }, async () => {
    for (let i = cursor++; i < labels.length; i = cursor++) {
      const doc = labels[i];
      try {
        const { parsed, usage } = await extract(doc);
        rows[i] = { doc, usage, score: scoreDocument(doc, variant.normalize(parsed, doc)) };
      } catch (error: any) {
        // Lỗi gọi mô hình tính là sai toàn bộ, không được bỏ khỏi mẫu số.
        rows[i] = { doc, failed: String(error?.message || error).slice(0, 200), score: scoreDocument(doc, { documentKind: '', candidates: [] }) };
      }
    }
  })
);

const done = rows.filter((r) => r.usage);
const failed = rows.filter((r) => r.failed);
const summary = summarize(rows.map((r) => r.score));
const latencies = done.map((r) => r.usage.latencyMs);
const costs = done.map((r) => r.usage.costUsd);
const report = {
  variant: args.variant, model: args.model, split: args.split, ranAt: new Date().toLocaleDateString('sv'),
  ...summary,
  callsFailed: failed.length,
  latencyMs: { p50: percentile(latencies, 50), p95: percentile(latencies, 95) },
  tokensPerDocument: {
    input: Math.round(done.reduce((a, r) => a + r.usage.inputTokens, 0) / (done.length || 1)),
    output: Math.round(done.reduce((a, r) => a + r.usage.outputTokens, 0) / (done.length || 1)),
  },
  costUsdPer1000Documents: costs.some((c) => c === null) ? null : Number(((costs.reduce((a, c) => a + c, 0) / (done.length || 1)) * 1000).toFixed(2)),
  errors: rows.flatMap((r) => r.score.errors.map((e: any) => ({ document: r.doc.id, ...e }))),
  wrongKind: rows.filter((r) => !r.score.kindCorrect).map((r) => r.doc.id),
};
// Quá nhiều lần gọi hỏng thì đó là số đo của đường truyền, không phải của mô hình.
const tooManyFailures = failed.length > rows.length * 0.02;
if (tooManyFailures) console.log(`\n${failed.length}/${rows.length} lần gọi hỏng, không lưu kết quả. Chạy lại để bù, phần đã xong nằm trong cache.`);
if (!args.limit && !tooManyFailures) {
  fs.mkdirSync(path.join(ROOT, 'results'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'results', `${args.variant}-${args.model}-${args.split}.json`), JSON.stringify(report, null, 1) + '\n');
}

const pct = (a: number, b: number) => `${((100 * a) / (b || 1)).toFixed(1)}% (${a}/${b})`;
console.log(`\n${args.variant} · ${args.model} · ${args.split}`);
console.log(`Chứng từ đúng hoàn toàn  ${pct(summary.documentsAllCorrect, summary.documents)}`);
console.log(`Loại tài liệu            ${pct(summary.kindCorrect, summary.documents)}`);
console.log(`Dòng tìm thấy            ${pct(summary.rows.matched, summary.rows.expected)}, thừa ${summary.rows.extra}`);
console.log(`Tất cả trường            ${pct(summary.fieldsCorrect, summary.fieldsTotal)}`);
for (const f of FIELDS) if (summary.fields[f]) console.log(`  ${f.padEnd(22)} ${pct(summary.fields[f]!.correct, summary.fields[f]!.total)}`);
console.log(`Sai mà báo đáng tin      ${summary.silentErrors}; nhắc thừa ${summary.needlessReviews}`);
console.log(`Độ trễ p50/p95           ${report.latencyMs.p50}/${report.latencyMs.p95} ms; lỗi gọi ${failed.length}`);
console.log(`Token vào/ra             ${report.tokensPerDocument.input}/${report.tokensPerDocument.output}; ${report.costUsdPer1000Documents} USD/1000 chứng từ`);
if (failed[0]) console.log('Lỗi đầu tiên:', failed[0].failed);
if (args.errors) for (const e of report.errors) console.log(`  ${e.document}#${e.row} ${e.field}: cần ${JSON.stringify(e.expected)}, nhận ${JSON.stringify(e.actual)}${e.silent ? ' [không nhắc]' : ''}`);
