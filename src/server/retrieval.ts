import tt152 from '../data/tt152.json';
import { LEGAL_RULES } from '../data/legalRules';
import { foldVietnamese } from '../utils/crossChecks';

export interface Passage {
  id: string;
  source: string;
  location: string;
  title: string;
  text: string;
  url: string;
}

const TT152 = LEGAL_RULES.find((rule) => rule.id === 'tt-152-2025')!;

/**
 * Toàn văn Thông tư 152 (trích từ Công báo) và phần tóm tắt các văn bản khác trong legalRules.
 * Tóm tắt được ghi rõ là tóm tắt để người dùng biết cần mở bản gốc khi cần câu chữ chính xác.
 */
export const PASSAGES: Passage[] = [
  ...tt152.map((p) => ({ ...p, source: TT152.title, url: TT152.officialSourceUrl })),
  ...LEGAL_RULES.filter((rule) => rule.id !== TT152.id).map((rule) => ({
    id: rule.id,
    source: rule.title,
    location: 'Tóm tắt trong Ledgerstead',
    title: rule.summary,
    text: [...rule.keyTakeaways, `Áp dụng cho: ${rule.appliesTo}`, `Hiệu lực: ${rule.effectiveDate}. ${rule.status}.`].join('\n'),
    url: rule.officialSourceUrl,
  })),
];

// Cách người dùng hay gõ -> từ dùng trong văn bản.
const SYNONYMS: Array<[RegExp, string]> = [
  [/\bvat\b/g, 'gtgt gia tri gia tang'],
  [/\bgtgt\b/g, 'gtgt gia tri gia tang'],
  [/\btncn\b/g, 'tncn thu nhap ca nhan'],
  [/\bhddt\b/g, 'hoa don dien tu'],
  [/\b(cat|giu) (giay to|so sach|chung tu|hoa don)\b/g, 'luu tru tai lieu'],
  [/\bton kho\b/g, 'nhap xuat ton hang hoa'],
  [/\bgiu (lai )?(bao lau|may nam)\b/g, 'thoi han luu tru'],
];
const STOPWORDS = new Set('la va cua cho co khong thi nao gi bao nhieu toi minh duoc phai can khi neu voi theo tai cac nhung mot nay do de ho kinh doanh ca nhan'.split(' '));

/** Từ đơn và cặp từ liền nhau: tiếng Việt nhiều từ ghép nên cặp từ phân biệt nghĩa tốt hơn. */
function terms(text: string): string[] {
  const words = foldVietnamese(text).split(' ').filter(Boolean);
  const singles = words.filter((w) => !STOPWORDS.has(w));
  const pairs = words.slice(1).map((w, i) => `${words[i]}_${w}`).filter((p) => !p.split('_').every((w) => STOPWORDS.has(w)));
  return [...singles, ...pairs];
}

const index = PASSAGES.map((p) => {
  // Tiêu đề nói đúng chủ đề của đoạn nên tính hai lần.
  const counts = new Map<string, number>();
  const all = terms(`${p.source}. ${p.title}. ${p.title}. ${p.text}`);
  for (const t of all) counts.set(t, (counts.get(t) || 0) + 1);
  return { passage: p, counts, length: all.length };
});
const averageLength = index.reduce((sum, d) => sum + d.length, 0) / index.length;
const documentFrequency = new Map<string, number>();
for (const d of index) for (const t of d.counts.keys()) documentFrequency.set(t, (documentFrequency.get(t) || 0) + 1);

/** Tìm đoạn quy định theo BM25. Chỉ vài chục đoạn nên không cần kho vector. */
export function searchRegulations(query: string, limit = 4): Passage[] {
  let expanded = foldVietnamese(query);
  for (const [pattern, words] of SYNONYMS) expanded = expanded.replace(pattern, (m) => `${m} ${words}`);
  const wanted = new Set(terms(expanded));
  const [k1, b] = [1.4, 0.6];
  return index
    .map((d) => {
      let score = 0;
      for (const t of wanted) {
        const tf = d.counts.get(t);
        if (!tf) continue;
        const df = documentFrequency.get(t)!;
        const idf = Math.log(1 + (index.length - df + 0.5) / (df + 0.5));
        score += (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.length) / averageLength));
      }
      return { passage: d.passage, score };
    })
    .filter((r) => r.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((r) => r.passage);
}
