import React from 'react';
import { Calculator } from 'lucide-react';
import { BookEntry, BusinessProfile } from '../../types';
import { LEGAL_CHECKED_ON } from '../../data/legalRules';
import { formatVND } from '../../utils/formatters';
import {
  ANNUAL_TAX_EXEMPTION_THRESHOLD,
  FIRST_SUPPORTED_YEAR,
  calculateHouseholdTax,
  calculateIncomeMethodPit,
  defaultTaxCategory,
  summarizeYear,
} from '../../utils/taxEngine';

interface TaxEstimateCardProps {
  profile: BusinessProfile;
  entries: BookEntry[];
  onOpenRegulations: () => void;
}

const Row: React.FC<{ label: string; value: string; strong?: boolean }> = ({ label, value, strong }) => (
  <div className={`flex items-baseline justify-between gap-4 py-1.5 ${strong ? 'font-bold text-[#083B66] border-t border-[#D9E2EC]' : 'text-[#1F2937]'}`}>
    <dt>{label}</dt>
    <dd className="tabular-nums whitespace-nowrap">{value}</dd>
  </div>
);

export const TaxEstimateCard: React.FC<TaxEstimateCardProps> = ({
  profile,
  entries,
  onOpenRegulations,
}) => {
  const year = new Date().getFullYear();
  if (year < FIRST_SUPPORTED_YEAR) return null;

  const { revenueByCategory, expense } = summarizeYear(
    entries,
    year,
    defaultTaxCategory(profile.businessType)
  );
  const tax = calculateHouseholdTax(revenueByCategory, year);
  const income = calculateIncomeMethodPit(tax.totalRevenue, expense, year);
  const progress = Math.min(100, (tax.totalRevenue / ANNUAL_TAX_EXEMPTION_THRESHOLD) * 100);

  const status = tax.isTaxExempt
    ? tax.isNearThreshold
      ? `Còn ${formatVND(ANNUAL_TAX_EXEMPTION_THRESHOLD - tax.totalRevenue)} nữa là tới ngưỡng. Vượt ngưỡng thì thuế GTGT tính trên toàn bộ doanh thu cả năm.`
      : 'Doanh thu chưa vượt 1 tỷ đồng: chưa phải nộp thuế GTGT và TNCN, chỉ cần thông báo doanh thu năm.'
    : tax.requiresIncomeMethod
      ? 'Doanh thu trên 3 tỷ đồng: bắt buộc tính thuế TNCN trên thu nhập (doanh thu trừ chi phí).'
      : 'Doanh thu đã vượt 1 tỷ đồng. Hộ từ 1 đến 3 tỷ được chọn một trong hai cách tính thuế TNCN.';

  return (
    <section
      aria-labelledby="tax-estimate-title"
      className="bg-white rounded-2xl border border-[#D9E2EC] p-6 sm:p-7 shadow-xs space-y-4"
    >
      <div className="flex items-center gap-2">
        <Calculator className="w-5 h-5 text-[#0B5AA7]" />
        <h2 id="tax-estimate-title" className="text-base font-bold text-[#083B66]">
          Ước tính thuế năm {year}
        </h2>
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap justify-between gap-x-4 text-sm">
          <span className="text-[#1F2937]">
            Doanh thu đã ghi sổ: <strong>{formatVND(tax.totalRevenue)}</strong>
          </span>
          <span className="text-[#64748B]">Ngưỡng nộp thuế: 1 tỷ đồng/năm</span>
        </div>
        <div className="h-2 rounded-full bg-[#E8EEF4] overflow-hidden" aria-hidden="true">
          <div
            className={`h-full ${tax.isTaxExempt ? 'bg-[#16875B]' : 'bg-[#D97706]'}`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-sm text-[#475569]">{status}</p>
      </div>

      {!tax.isTaxExempt && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-5 text-sm">
          {!tax.requiresIncomeMethod && (
            <dl>
              <p className="font-bold text-[#1F2937] pb-1">Cách 1: theo tỷ lệ % doanh thu</p>
              <Row label="Thuế GTGT" value={formatVND(tax.totalVat)} />
              <Row label="Thuế TNCN (phần vượt 1 tỷ)" value={formatVND(tax.totalPit)} />
              {tax.pitReductionAmount > 0 && (
                <Row label="Giảm 30% thuế TNCN" value={`-${formatVND(tax.pitReductionAmount)}`} />
              )}
              <Row label="Tổng ước tính" value={formatVND(tax.totalTaxDue)} strong />
            </dl>
          )}
          <dl>
            <p className="font-bold text-[#1F2937] pb-1">
              {tax.requiresIncomeMethod ? 'Tính trên thu nhập' : 'Cách 2: thuế TNCN trên thu nhập'}
            </p>
            <Row label="Thuế GTGT" value={formatVND(tax.totalVat)} />
            <Row
              label={`Thuế TNCN (${income.rate}% của ${formatVND(income.taxableIncome)})`}
              value={formatVND(income.pit)}
            />
            {income.reduction > 0 && (
              <Row label="Giảm 30% thuế TNCN" value={`-${formatVND(income.reduction)}`} />
            )}
            <Row label="Tổng ước tính" value={formatVND(tax.totalVat + income.pitDue)} strong />
          </dl>
        </div>
      )}

      <p className="text-xs text-[#64748B] leading-relaxed">
        Chỉ tính chứng từ đã ghi sổ, theo quy định đối chiếu ngày {LEGAL_CHECKED_ON}. Chưa gồm cho thuê
        nhà đất và mức giảm thuế GTGT theo mặt hàng. Số chính thức do cơ quan thuế xác định.{' '}
        <button
          type="button"
          onClick={onOpenRegulations}
          className="font-semibold text-[#0B5AA7] hover:underline cursor-pointer"
        >
          Xem căn cứ
        </button>
      </p>
    </section>
  );
};
