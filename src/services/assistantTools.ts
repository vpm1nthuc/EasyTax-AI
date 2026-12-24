import { BookEntry, BusinessProfile } from '../types';
import {
  BusinessTaxCategory,
  calculateHouseholdTax,
  calculateIncomeMethodPit,
  defaultTaxCategory,
  FIRST_SUPPORTED_YEAR,
  HOUSEHOLD_TAX_RATES,
  summarizeYear,
} from '../utils/taxEngine';
import { foldVietnamese } from '../utils/crossChecks';
import { isValidCalendarDate } from '../utils/validation';

/** Công cụ trợ lý dùng trên sổ của người dùng. Chạy trong trình duyệt, chỉ đọc; không công cụ nào ghi sổ. */
export interface ToolContext {
  entries: BookEntry[];
  profile: BusinessProfile;
}
export type EntryDraft = Pick<BookEntry, 'transactionDate' | 'documentNumber' | 'description' | 'transactionType' | 'paymentMethod' | 'amount' | 'partnerName' | 'partnerTaxCode'>;
export interface ToolOutcome {
  result: Record<string, unknown>;
  /** Có khi công cụ soạn một chứng từ chờ người dùng kiểm tra. */
  draft?: EntryDraft;
}

const isDate = (value: unknown): value is string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  return Boolean(m) && isValidCalendarDate(Number(m![1]), Number(m![2]), Number(m![3]));
};
const toYear = (value: unknown) => (Number.isInteger(Number(value)) ? Number(value) : NaN);

function estimate(revenueByCategory: Partial<Record<BusinessTaxCategory, number>>, expense: number | null, year: number) {
  const tax = calculateHouseholdTax(revenueByCategory, year);
  const base = {
    year,
    totalRevenue: tax.totalRevenue,
    belowThreshold: tax.isTaxExempt,
    vat: tax.totalVat,
    byRevenueMethod: tax.requiresIncomeMethod
      ? 'Doanh thu trên 3 tỷ nên không được dùng cách tính theo tỷ lệ doanh thu'
      : { pitBeforeReduction: tax.totalPit, pitReduction: tax.pitReductionAmount, pitDue: tax.totalPit - tax.pitReductionAmount, totalDue: tax.totalTaxDue },
    note: 'Số ước tính, đơn vị VND.',
  };
  if (expense === null || tax.isTaxExempt) return base;
  const income = calculateIncomeMethodPit(tax.totalRevenue, expense, year);
  return { ...base, byIncomeMethod: { expense, ...income, totalDue: tax.totalVat + income.pitDue } };
}

export function runLedgerTool(name: string, args: Record<string, any>, { entries, profile }: ToolContext): ToolOutcome {
  const fallback = defaultTaxCategory(profile.businessType);

  if (name === 'get_ledger_summary') {
    const from = isDate(args.from) ? args.from : '';
    const to = isDate(args.to) ? args.to : '';
    if (!from || !to || from > to) return { result: { error: 'Cần from và to hợp lệ, dạng YYYY-MM-DD.' } };
    const inRange = entries.filter((e) => e.transactionDate >= from && e.transactionDate <= to);
    const confirmed = inRange.filter((e) => e.status === 'confirmed');
    const total = (type: string) => confirmed.filter((e) => e.transactionType === type).reduce((sum, e) => sum + e.amount, 0);
    const byMonth: Record<string, { revenue: number; expense: number }> = {};
    for (const e of confirmed) {
      const slot = (byMonth[e.transactionDate.slice(0, 7)] ??= { revenue: 0, expense: 0 });
      if (e.transactionType === 'Doanh thu') slot.revenue += e.amount;
      else if (e.transactionType === 'Chi phí') slot.expense += e.amount;
    }
    const revenue = total('Doanh thu');
    const expense = total('Chi phí');
    return { result: { from, to, revenue, expense, difference: revenue - expense, confirmedEntries: confirmed.length, draftsNotCounted: inRange.length - confirmed.length, byMonth } };
  }

  if (name === 'find_entries') {
    const text = foldVietnamese(args.text);
    const found = entries
      .filter((e) => !text || foldVietnamese(`${e.documentNumber} ${e.description} ${e.partnerName}`).includes(text))
      .filter((e) => !isDate(args.from) || e.transactionDate >= args.from)
      .filter((e) => !isDate(args.to) || e.transactionDate <= args.to)
      .filter((e) => !args.type || e.transactionType === args.type)
      .filter((e) => !(Number(args.minAmount) > 0) || e.amount >= Number(args.minAmount))
      .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));
    return {
      result: {
        matched: found.length,
        totalAmount: found.reduce((sum, e) => sum + e.amount, 0),
        shown: found.slice(0, 20).map((e) => ({ date: e.transactionDate, number: e.documentNumber, description: e.description, type: e.transactionType, amount: e.amount, partner: e.partnerName, status: e.status })),
      },
    };
  }

  if (name === 'estimate_tax') {
    const year = toYear(args.year);
    if (!(year >= FIRST_SUPPORTED_YEAR)) return { result: { error: `Chỉ tính được từ kỳ thuế ${FIRST_SUPPORTED_YEAR}.` } };
    if (args.revenue === undefined) {
      const { revenueByCategory, expense } = summarizeYear(entries, year, fallback);
      return { result: { basedOn: 'Chứng từ đã ghi sổ', ...estimate(revenueByCategory, expense, year) } };
    }
    const revenue = Number(args.revenue);
    if (!(revenue >= 0)) return { result: { error: 'Doanh thu giả định không hợp lệ.' } };
    const category = (args.category in HOUSEHOLD_TAX_RATES ? args.category : fallback) as BusinessTaxCategory;
    const expense = args.expense === undefined ? null : Math.max(0, Number(args.expense) || 0);
    return { result: { basedOn: 'Số giả định trong câu hỏi', category: HOUSEHOLD_TAX_RATES[category].name, ...estimate({ [category]: revenue }, expense, year) } };
  }

  if (name === 'draft_entry') {
    const amount = Math.round(Number(args.amount));
    const problems = [
      !isDate(args.transactionDate) && 'ngày',
      !(amount > 0) && 'số tiền',
      !String(args.description || '').trim() && 'nội dung',
      !['Doanh thu', 'Chi phí'].includes(args.transactionType) && 'loại giao dịch',
    ].filter(Boolean);
    if (problems.length) return { result: { error: `Chưa soạn được, thiếu hoặc sai: ${problems.join(', ')}. Hãy hỏi lại người dùng.` } };
    const draft: EntryDraft = {
      transactionDate: args.transactionDate,
      documentNumber: String(args.documentNumber || '').trim(),
      description: String(args.description).trim(),
      transactionType: args.transactionType,
      paymentMethod: ['Chuyển khoản', 'Tiền mặt'].includes(args.paymentMethod) ? args.paymentMethod : '',
      amount,
      partnerName: String(args.partnerName || '').trim(),
      partnerTaxCode: '',
    };
    return { draft, result: { status: 'Đã soạn nháp, CHƯA ghi sổ. Người dùng phải mở nháp, kiểm tra và tự bấm ghi sổ.', draft } };
  }

  return { result: { error: `Không có công cụ ${name}.` } };
}
