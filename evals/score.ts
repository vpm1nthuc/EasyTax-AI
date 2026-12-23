/** Chấm kết quả trích xuất so với đáp án. Không gọi mạng nên có test riêng. */

export const FIELDS = [
  'transactionDate',
  'documentNumber',
  'amount',
  'transactionType',
  'paymentMethod',
  'partnerName',
  'partnerTaxCode',
  'direction',
] as const;
export type Field = (typeof FIELDS)[number];
type Tx = Partial<Record<Field, any>> & { fieldConfidence?: Record<string, number> };

/** Từ mức này trở lên, giao diện coi giá trị là đáng tin và không nhắc người dùng kiểm tra. */
export const TRUSTED_CONFIDENCE = 80;

const fold = (value: any) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Tên và số chứng từ bỏ qua hoa thường, dấu tiếng Việt và ký tự ngăn cách; các trường khác phải khớp hẳn. */
export function sameValue(field: Field, expected: any, actual: any): boolean {
  if (field === 'amount') return Number(expected) === Number(actual);
  if (field === 'partnerName') return fold(expected) === fold(actual);
  if (field === 'documentNumber' || field === 'partnerTaxCode') {
    return fold(expected).replace(/ /g, '') === fold(actual).replace(/ /g, '');
  }
  return String(expected ?? '') === String(actual ?? '');
}

/** Ghép dòng đáp án với dòng mô hình trả về, giữ thứ tự (LCS có trọng số). */
export function alignRows(expected: Tx[], actual: Tx[]): Array<number | null> {
  const weight = (a: Tx, b: Tx) =>
    (sameValue('documentNumber', a.documentNumber, b.documentNumber) ? 2 : 0) +
    (sameValue('amount', a.amount, b.amount) ? 1 : 0) +
    (sameValue('transactionDate', a.transactionDate, b.transactionDate) ? 1 : 0);
  const n = expected.length;
  const m = actual.length;
  const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const scoreOf = (i: number, j: number) => {
    const w = weight(expected[i], actual[j]);
    return w >= 2 ? w : -1;
  };
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const w = scoreOf(i, j);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], w > 0 ? w + best[i + 1][j + 1] : 0);
    }
  }
  const pairs: Array<number | null> = new Array(n).fill(null);
  for (let i = 0, j = 0; i < n && j < m; ) {
    const w = scoreOf(i, j);
    if (w > 0 && best[i][j] === w + best[i + 1][j + 1]) pairs[i++] = j++;
    else if (best[i][j] === best[i + 1][j]) i++;
    else j++;
  }
  return pairs;
}

export interface FieldError {
  row: number;
  field: Field;
  expected: any;
  actual: any;
  /** Sai mà vẫn được báo là đáng tin. */
  silent: boolean;
}
export interface DocScore {
  kindCorrect: boolean;
  expectedRows: number;
  matchedRows: number;
  extraRows: number;
  fields: Partial<Record<Field, { correct: number; total: number }>>;
  errors: FieldError[];
  /** Số giá trị đúng nhưng vẫn bị nhắc kiểm tra. */
  needlessReviews: number;
  allCorrect: boolean;
}

export function scoreDocument(
  label: { documentKind: string; transactions: Tx[] },
  result: { documentKind: string; candidates: Tx[] }
): DocScore {
  const expected = label.transactions;
  const actual = result.candidates;
  // Chứng từ đơn: luôn so với dòng đầu tiên, vì đó là dòng giao diện hiển thị.
  const pairs = label.documentKind === 'single_document' ? [actual.length ? 0 : null] : alignRows(expected, actual);
  const fields: DocScore['fields'] = {};
  const errors: FieldError[] = [];
  let needlessReviews = 0;

  expected.forEach((tx, row) => {
    const got = pairs[row] === null ? undefined : actual[pairs[row]!];
    for (const field of FIELDS) {
      if (!(field in tx)) continue;
      const slot = (fields[field] ??= { correct: 0, total: 0 });
      slot.total++;
      const trusted = (got?.fieldConfidence?.[field] ?? 0) >= TRUSTED_CONFIDENCE;
      if (got && sameValue(field, tx[field], got[field])) {
        slot.correct++;
        if (!trusted && String(tx[field]) !== '') needlessReviews++;
      } else {
        errors.push({ row, field, expected: tx[field], actual: got?.[field] ?? null, silent: Boolean(got) && trusted });
      }
    }
  });

  const matchedRows = pairs.filter((p) => p !== null).length;
  const extraRows = Math.max(0, actual.length - matchedRows);
  const kindCorrect = label.documentKind === result.documentKind;
  return {
    kindCorrect,
    expectedRows: expected.length,
    matchedRows,
    extraRows,
    fields,
    errors,
    needlessReviews,
    allCorrect: kindCorrect && errors.length === 0 && extraRows === 0,
  };
}

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

export function summarize(scores: DocScore[]) {
  const fields: Partial<Record<Field, { correct: number; total: number }>> = {};
  for (const s of scores) {
    for (const [f, v] of Object.entries(s.fields) as Array<[Field, { correct: number; total: number }]>) {
      const slot = (fields[f] ??= { correct: 0, total: 0 });
      slot.correct += v.correct;
      slot.total += v.total;
    }
  }
  const sum = (pick: (s: DocScore) => number) => scores.reduce((a, s) => a + pick(s), 0);
  const all = Object.values(fields);
  return {
    documents: scores.length,
    documentsAllCorrect: sum((s) => Number(s.allCorrect)),
    kindCorrect: sum((s) => Number(s.kindCorrect)),
    rows: { expected: sum((s) => s.expectedRows), matched: sum((s) => s.matchedRows), extra: sum((s) => s.extraRows) },
    fieldsCorrect: all.reduce((a, v) => a + v.correct, 0),
    fieldsTotal: all.reduce((a, v) => a + v.total, 0),
    fields,
    silentErrors: sum((s) => s.errors.filter((e) => e.silent).length),
    needlessReviews: sum((s) => s.needlessReviews),
  };
}
