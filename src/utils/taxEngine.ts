/**
 * KêDễ AI - Vietnamese Tax Engine for Household Businesses (Hộ Kinh Doanh)
 * Conforming strictly to Circular 40/2021/TT-BTC of the Ministry of Finance.
 */

export type BusinessTaxCategory =
  | 'goods_distribution' // Phân phối, cung cấp hàng hóa
  | 'services_construction_no_materials' // Dịch vụ, xây dựng không bao thầu nguyên vật liệu
  | 'production_transport_services_with_goods' // Sản xuất, vận tải, dịch vụ có gắn với hàng hóa, xây dựng có bao thầu
  | 'other_activities'; // Hoạt động kinh doanh khác

export interface TaxRateRule {
  id: BusinessTaxCategory;
  name: string;
  vatRate: number; // Tỷ lệ thuế GTGT (%)
  pitRate: number; // Tỷ lệ thuế TNCN (%)
  totalRate: number; // Tổng tỷ lệ (%)
  description: string;
}

export const CIRCULAR_40_TAX_RATES: Record<BusinessTaxCategory, TaxRateRule> = {
  goods_distribution: {
    id: 'goods_distribution',
    name: 'Phân phối, cung cấp hàng hóa',
    vatRate: 1.0,
    pitRate: 0.5,
    totalRate: 1.5,
    description: 'Bán buôn, bán lẻ các loại hàng hóa (trừ giá trị hàng hóa đại lý bán đúng giá hưởng hoa hồng).',
  },
  services_construction_no_materials: {
    id: 'services_construction_no_materials',
    name: 'Dịch vụ, xây dựng không bao thầu NVL',
    vatRate: 5.0,
    pitRate: 2.0,
    totalRate: 7.0,
    description: 'Dịch vụ lưu trú, ăn uống không bao thầu, dịch vụ tư vấn, thiết kế, môi giới, vận tải, xây dựng không bao thầu NVL.',
  },
  production_transport_services_with_goods: {
    id: 'production_transport_services_with_goods',
    name: 'Sản xuất, vận tải, dịch vụ gắn với hàng hóa',
    vatRate: 3.0,
    pitRate: 1.5,
    totalRate: 4.5,
    description: 'Sản xuất chế biến hàng hóa, dịch vụ ăn uống có chế biến, xây dựng có bao thầu nguyên vật liệu.',
  },
  other_activities: {
    id: 'other_activities',
    name: 'Hoạt động kinh doanh khác',
    vatRate: 2.0,
    pitRate: 1.0,
    totalRate: 3.0,
    description: 'Hoạt động kinh doanh khác chưa được quy định ở các nhóm ngành trên.',
  },
};

export const ANNUAL_TAX_EXEMPTION_THRESHOLD = 100_000_000; // 100 triệu VNĐ/năm
export const WARNING_PROXIMITY_THRESHOLD = 80_000_000; // 80 triệu VNĐ/năm

export interface TaxCategoryBreakdown {
  category: BusinessTaxCategory;
  categoryName: string;
  revenue: number;
  vatRate: number;
  pitRate: number;
  vatAmount: number;
  pitAmount: number;
  totalTax: number;
}

export interface TaxCalculationResult {
  totalRevenue: number;
  isTaxExempt: boolean; // Dưới hoặc bằng 100 triệu/năm
  isNearThreshold: boolean; // Từ 80 đến 100 triệu/năm
  totalVat: number;
  totalPit: number;
  totalTaxDue: number;
  breakdown: TaxCategoryBreakdown[];
  legalBasis: {
    documentNumber: string;
    documentTitle: string;
    effectiveDate: string;
    sourceTitle: string;
    sourceUrl: string;
    disclaimer: string;
  };
  warnings: string[];
}

/**
 * Calculates VAT (GTGT) and Personal Income Tax (TNCN) for household businesses
 * in full compliance with Circular 40/2021/TT-BTC.
 */
export function calculateHouseholdTax(
  revenueByCategory: Partial<Record<BusinessTaxCategory, number>> | number,
  defaultCategory: BusinessTaxCategory = 'goods_distribution'
): TaxCalculationResult {
  const breakdownMap: Record<BusinessTaxCategory, number> = {
    goods_distribution: 0,
    services_construction_no_materials: 0,
    production_transport_services_with_goods: 0,
    other_activities: 0,
  };

  if (typeof revenueByCategory === 'number') {
    breakdownMap[defaultCategory] = Math.max(0, revenueByCategory);
  } else {
    for (const [key, val] of Object.entries(revenueByCategory)) {
      if (key in breakdownMap && typeof val === 'number') {
        breakdownMap[key as BusinessTaxCategory] = Math.max(0, val);
      }
    }
  }

  const totalRevenue = Object.values(breakdownMap).reduce((sum, rev) => sum + rev, 0);
  const isTaxExempt = totalRevenue <= ANNUAL_TAX_EXEMPTION_THRESHOLD;
  const isNearThreshold = totalRevenue >= WARNING_PROXIMITY_THRESHOLD && totalRevenue <= ANNUAL_TAX_EXEMPTION_THRESHOLD;

  const breakdown: TaxCategoryBreakdown[] = [];
  let totalVat = 0;
  let totalPit = 0;

  for (const catKey of Object.keys(CIRCULAR_40_TAX_RATES) as BusinessTaxCategory[]) {
    const rule = CIRCULAR_40_TAX_RATES[catKey];
    const revenue = breakdownMap[catKey];

    let vatAmount = 0;
    let pitAmount = 0;

    if (!isTaxExempt && revenue > 0) {
      vatAmount = Math.round((revenue * rule.vatRate) / 100);
      pitAmount = Math.round((revenue * rule.pitRate) / 100);
      totalVat += vatAmount;
      totalPit += pitAmount;
    }

    breakdown.push({
      category: catKey,
      categoryName: rule.name,
      revenue,
      vatRate: rule.vatRate,
      pitRate: rule.pitRate,
      vatAmount,
      pitAmount,
      totalTax: vatAmount + pitAmount,
    });
  }

  const warnings: string[] = [];
  if (isTaxExempt) {
    if (isNearThreshold) {
      warnings.push(
        `Doanh thu đạt ${new Intl.NumberFormat('vi-VN').format(totalRevenue)} đ (đã tiệm cận ngưỡng 100.000.000 đ/năm). Khi vượt 100 triệu đ, toàn bộ doanh thu trong năm sẽ phát sinh nghĩa vụ nộp thuế GTGT và TNCN.`
      );
    } else {
      warnings.push(
        'Doanh thu trong năm từ 100 triệu đồng trở xuống thuộc diện miễn nộp thuế GTGT và thuế TNCN theo Thông tư 40/2021/TT-BTC.'
      );
    }
  } else {
    warnings.push(
      'Doanh thu đã vượt ngưỡng 100 triệu đồng/năm. Toàn bộ doanh thu áp dụng tỷ lệ thuế GTGT và TNCN tương ứng theo từng nhóm ngành nghề.'
    );
  }

  return {
    totalRevenue,
    isTaxExempt,
    isNearThreshold,
    totalVat,
    totalPit,
    totalTaxDue: totalVat + totalPit,
    breakdown,
    legalBasis: {
      documentNumber: 'Thông tư 40/2021/TT-BTC',
      documentTitle: 'Hướng dẫn thuế giá trị gia tăng, thuế thu nhập cá nhân và quản lý thuế đối với hộ kinh doanh, cá nhân kinh doanh',
      effectiveDate: '01/08/2021',
      sourceTitle: 'Cổng Thông tin Điện tử Bộ Tài chính',
      sourceUrl: 'https://mof.gov.vn/webcenter/portal/btc/r/m/vbpq',
      disclaimer: 'Thông tin dùng để hỗ trợ tham khảo, cần đối chiếu nguồn chính thức trước khi thực hiện.',
    },
    warnings,
  };
}
