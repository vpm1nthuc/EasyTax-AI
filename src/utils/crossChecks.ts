/** Các phép đối chiếu để biết một giá trị đọc được có đáng tin không, không cần đến mô hình AI. */

export const foldVietnamese = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const DIGITS: Record<string, number> = {
  khong: 0, mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, lam: 5, nham: 5, sau: 6, bay: 7, tam: 8, chin: 9,
};
const UNITS: Record<string, number> = { nghin: 1e3, ngan: 1e3, trieu: 1e6, ty: 1e9, ti: 1e9 };
const FILLERS = new Set(['le', 'linh', 'dong', 'chan', 'va', 'vnd', 'viet']);

/** "Một triệu hai trăm nghìn đồng" -> 1200000. Trả về null khi có từ không hiểu được. */
export function parseAmountInWords(text: unknown): number | null {
  const words = foldVietnamese(text).split(' ').filter(Boolean);
  let total = 0;
  let group = 0;
  let digit: number | null = null;
  let seen = false;

  for (const [i, word] of words.entries()) {
    if (word === 'nam' && words[i - 1] === 'viet') continue; // "đồng Việt Nam"
    if (word in DIGITS) {
      if (digit !== null) return null;
      digit = DIGITS[word];
      seen = true;
    } else if (word === 'tram') {
      group += (digit ?? 1) * 100;
      digit = null;
    } else if (word === 'muoi') {
      group += (digit ?? 1) * 10;
      digit = null;
      seen = true;
    } else if (word in UNITS) {
      total += (group + (digit ?? 0)) * UNITS[word];
      group = 0;
      digit = null;
    } else if (!FILLERS.has(word)) {
      return null;
    }
  }
  return seen ? total + group + (digit ?? 0) : null;
}

/**
 * Chữ số thứ 10 của mã số thuế là chữ số kiểm tra, nên đọc sai một số thường bị phát hiện.
 * Trả về null với số định danh cá nhân 12 số, vì loại này không có chữ số kiểm tra.
 */
export function hasValidTaxCodeChecksum(taxCode: unknown): boolean | null {
  const digits = String(taxCode ?? '').replace(/\D/g, '');
  if (digits.length === 12) return null;
  if (digits.length !== 10 && digits.length !== 13) return false;
  const weights = [31, 29, 23, 19, 17, 13, 7, 5, 3];
  const sum = weights.reduce((acc, w, i) => acc + w * Number(digits[i]), 0);
  return 10 - (sum % 11) === Number(digits[9]);
}

const PURPOSE =
  /\b(don hang|tien hang|ban hang|mua hang|nhap hang|hang hoa|dat coc|tien coc|hoa don|hop dong|thanh toan|tra gop|tien dien|tien nuoc|internet|cuoc|thue|mat bang|kho bai|(?:tra|tien|chi) luong|luong (?:thang|nhan vien|nv|t\d)|tien cong|phi|le phi|bao hiem|nguyen lieu|vat lieu|van chuyen|ship|quang cao|sua chua|dich vu|lai vay|doanh thu|doanh so)\b/;

// "luong" đứng một mình thường là họ Lương trong tên người chuyển.
/** Diễn giải có nói lý do của khoản tiền không. "NGUYEN VAN A chuyen tien" thì không. */
export function statesPurpose(description: unknown): boolean {
  return PURPOSE.test(foldVietnamese(description));
}

/** Khoản tiền chỉ ghi là chuyển, rút hoặc nộp mà không có lý do. */
export function isBareTransfer(description: unknown): boolean {
  return /\b(chuyen tien|chuyen khoan|ck|ct|rut tien|nop tien)\b/.test(foldVietnamese(description)) && !statesPurpose(description);
}

export interface StatementRow {
  direction: 'credit' | 'debit' | 'unknown';
  amount: number;
  balanceAfter: number | null;
}

/** Suy ra chiều tiền từ số dư khi mô hình không chắc. */
export function inferDirections(rows: StatementRow[], opening: number | null): StatementRow[] {
  let previous = opening;
  return rows.map((row) => {
    const change = previous === null || row.balanceAfter === null ? null : row.balanceAfter - previous;
    previous = row.balanceAfter;
    if (row.direction !== 'unknown' || change === null || Math.abs(change) !== row.amount) return row;
    return { ...row, direction: change > 0 ? 'credit' : 'debit' };
  });
}

/**
 * Đối chiếu từng dòng sao kê với số dư. Mỗi phần tử: true khớp, false lệch, null không đủ dữ liệu.
 * `complete` cho biết số dư đầu kỳ cộng trừ các dòng có ra đúng số dư cuối kỳ không.
 */
export function checkStatement(rows: StatementRow[], opening: number | null, closing: number | null) {
  let previous = opening;
  const signed = (r: StatementRow) => (r.direction === 'credit' ? r.amount : -r.amount);
  const perRow = rows.map((row) => {
    const ok =
      previous === null || row.balanceAfter === null || row.direction === 'unknown'
        ? null
        : previous + signed(row) === row.balanceAfter;
    previous = row.balanceAfter;
    return ok;
  });
  const complete =
    opening === null || closing === null || rows.some((r) => r.direction === 'unknown')
      ? null
      : rows.reduce((sum, r) => sum + signed(r), opening) === closing;
  return { perRow, complete };
}
