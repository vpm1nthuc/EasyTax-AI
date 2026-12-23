/**
 * Ước tính thuế hộ kinh doanh theo quy định áp dụng từ kỳ thuế 2026.
 *
 * - Nghị định 68/2026/NĐ-CP, sửa đổi bởi Nghị định 141/2026/NĐ-CP: ngưỡng 1 tỷ đồng/năm.
 * - Luật Thuế TNCN 109/2025/QH15, Điều 7: thuế TNCN tính trên phần doanh thu vượt ngưỡng,
 *   hoặc trên thu nhập (doanh thu trừ chi phí) với thuế suất 15%, 17%, 20%.
 * - Nghị quyết 43/2026/QH16 và Nghị định 398/2026/NĐ-CP: giảm 30% thuế TNCN phải nộp,
 *   kỳ thuế 2026 và 2027, doanh thu năm không quá 10 tỷ đồng.
 *
 * Chưa hỗ trợ: cho thuê bất động sản, đại lý bảo hiểm/xổ số, nội dung số, và mức giảm thuế
 * GTGT theo từng nhóm hàng hóa.
 */

export type BusinessTaxCategory =
  | 'goods_distribution'
  | 'services_construction_no_materials'
  | 'production_transport_services_with_goods'
  | 'other_activities';

export interface TaxRateRule {
  id: BusinessTaxCategory;
  name: string;
  vatRate: number;
  pitRate: number;
}

export const HOUSEHOLD_TAX_RATES: Record<BusinessTaxCategory, TaxRateRule> = {
  goods_distribution: {
    id: 'goods_distribution',
    name: 'Phân phối, cung cấp hàng hóa',
    vatRate: 1,
    pitRate: 0.5,
  },
  services_construction_no_materials: {
    id: 'services_construction_no_materials',
    name: 'Dịch vụ, xây dựng không bao thầu nguyên vật liệu',
    vatRate: 5,
    pitRate: 2,
  },
  production_transport_services_with_goods: {
    id: 'production_transport_services_with_goods',
    name: 'Sản xuất, vận tải, dịch vụ có gắn với hàng hóa',
    vatRate: 3,
    pitRate: 1.5,
  },
  other_activities: {
    id: 'other_activities',
    name: 'Hoạt động kinh doanh khác',
    vatRate: 2,
    pitRate: 1,
  },
};

export const TAX_CATEGORY_IDS = Object.keys(HOUSEHOLD_TAX_RATES) as BusinessTaxCategory[];

/** Kỳ thuế đầu tiên áp dụng bộ quy định này. */
export const FIRST_SUPPORTED_YEAR = 2026;
export const ANNUAL_TAX_EXEMPTION_THRESHOLD = 1_000_000_000;
export const WARNING_PROXIMITY_THRESHOLD = 800_000_000;
/** Trên mức này bắt buộc tính thuế TNCN trên thu nhập. */
export const INCOME_METHOD_REQUIRED_ABOVE = 3_000_000_000;
export const PIT_REDUCTION = { rate: 0.3, maxRevenue: 10_000_000_000, years: [2026, 2027] };

export function defaultTaxCategory(businessType?: string): BusinessTaxCategory {
  switch (businessType) {
    case 'Dịch vụ':
      return 'services_construction_no_materials';
    case 'Sản xuất':
      return 'production_transport_services_with_goods';
    case 'Khác':
      return 'other_activities';
    default:
      return 'goods_distribution';
  }
}

export function incomeMethodRate(annualRevenue: number): number {
  if (annualRevenue <= 3_000_000_000) return 15;
  if (annualRevenue <= 50_000_000_000) return 17;
  return 20;
}

export function pitReduction(pit: number, annualRevenue: number, year: number): number {
  const eligible =
    annualRevenue <= PIT_REDUCTION.maxRevenue && PIT_REDUCTION.years.includes(year);
  return eligible ? Math.round(pit * PIT_REDUCTION.rate) : 0;
}

export interface TaxCategoryBreakdown {
  category: BusinessTaxCategory;
  categoryName: string;
  revenue: number;
  /** Doanh thu tính thuế TNCN sau khi trừ ngưỡng. */
  pitTaxableRevenue: number;
  vatRate: number;
  pitRate: number;
  vatAmount: number;
  pitAmount: number;
}

export interface TaxCalculationResult {
  year: number;
  totalRevenue: number;
  isTaxExempt: boolean;
  isNearThreshold: boolean;
  /** Doanh thu trên 3 tỷ: thuế TNCN theo tỷ lệ doanh thu không còn áp dụng. */
  requiresIncomeMethod: boolean;
  totalVat: number;
  /** Thuế TNCN theo tỷ lệ % trên doanh thu, trước khi giảm 30%. */
  totalPit: number;
  pitReductionAmount: number;
  totalTaxDue: number;
  breakdown: TaxCategoryBreakdown[];
}

export function calculateHouseholdTax(
  revenueByCategory: Partial<Record<BusinessTaxCategory, number>>,
  year: number
): TaxCalculationResult {
  const revenueOf = (id: BusinessTaxCategory) => Math.max(0, revenueByCategory[id] || 0);
  const totalRevenue = TAX_CATEGORY_IDS.reduce((sum, id) => sum + revenueOf(id), 0);
  const isTaxExempt = totalRevenue <= ANNUAL_TAX_EXEMPTION_THRESHOLD;
  const requiresIncomeMethod = totalRevenue > INCOME_METHOD_REQUIRED_ABOVE;

  // Hộ có nhiều ngành nghề được chọn nơi trừ ngưỡng: trừ vào nhóm có thuế suất cao nhất trước.
  let remainingDeduction = ANNUAL_TAX_EXEMPTION_THRESHOLD;
  const deductionOf = new Map<BusinessTaxCategory, number>();
  [...TAX_CATEGORY_IDS]
    .sort((a, b) => HOUSEHOLD_TAX_RATES[b].pitRate - HOUSEHOLD_TAX_RATES[a].pitRate)
    .forEach((id) => {
      const deduction = Math.min(remainingDeduction, revenueOf(id));
      deductionOf.set(id, deduction);
      remainingDeduction -= deduction;
    });

  const breakdown = TAX_CATEGORY_IDS.map((id) => {
    const rule = HOUSEHOLD_TAX_RATES[id];
    const revenue = revenueOf(id);
    const pitTaxableRevenue =
      isTaxExempt || requiresIncomeMethod ? 0 : revenue - (deductionOf.get(id) || 0);
    return {
      category: id,
      categoryName: rule.name,
      revenue,
      pitTaxableRevenue,
      vatRate: rule.vatRate,
      pitRate: rule.pitRate,
      vatAmount: isTaxExempt ? 0 : Math.round((revenue * rule.vatRate) / 100),
      pitAmount: Math.round((pitTaxableRevenue * rule.pitRate) / 100),
    };
  });

  const totalVat = breakdown.reduce((sum, b) => sum + b.vatAmount, 0);
  const totalPit = breakdown.reduce((sum, b) => sum + b.pitAmount, 0);
  const pitReductionAmount = pitReduction(totalPit, totalRevenue, year);

  return {
    year,
    totalRevenue,
    isTaxExempt,
    isNearThreshold: isTaxExempt && totalRevenue >= WARNING_PROXIMITY_THRESHOLD,
    requiresIncomeMethod,
    totalVat,
    totalPit,
    pitReductionAmount,
    totalTaxDue: totalVat + totalPit - pitReductionAmount,
    breakdown,
  };
}

/** Thuế TNCN theo phương pháp thu nhập: (doanh thu - chi phí hợp lý) x thuế suất. */
export function calculateIncomeMethodPit(annualRevenue: number, annualExpense: number, year: number) {
  const rate = incomeMethodRate(annualRevenue);
  const taxableIncome = Math.max(0, annualRevenue - annualExpense);
  const pit =
    annualRevenue <= ANNUAL_TAX_EXEMPTION_THRESHOLD ? 0 : Math.round((taxableIncome * rate) / 100);
  const reduction = pitReduction(pit, annualRevenue, year);
  return { rate, taxableIncome, pit, reduction, pitDue: pit - reduction };
}

interface LedgerLine {
  transactionDate: string;
  transactionType: string;
  status: string;
  amount: number;
  taxCategory?: BusinessTaxCategory;
}

/** Gộp chứng từ đã ghi sổ của một năm thành doanh thu theo nhóm ngành và tổng chi phí. */
export function summarizeYear(
  entries: LedgerLine[],
  year: number,
  fallbackCategory: BusinessTaxCategory
) {
  const revenueByCategory: Partial<Record<BusinessTaxCategory, number>> = {};
  let expense = 0;
  for (const e of entries) {
    if (e.status !== 'confirmed' || !(e.transactionDate || '').startsWith(`${year}-`)) continue;
    if (e.transactionType === 'Doanh thu') {
      const id = e.taxCategory || fallbackCategory;
      revenueByCategory[id] = (revenueByCategory[id] || 0) + e.amount;
    } else if (e.transactionType === 'Chi phí') {
      expense += e.amount;
    }
  }
  return { revenueByCategory, expense };
}
