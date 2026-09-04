import { BusinessProfile, BookEntry, ImpactMetrics, LegalRule, ComplianceTask } from '../types';

export const INITIAL_BUSINESS_PROFILE: BusinessProfile = {
  id: 'main',
  businessName: 'Hộ Kinh Doanh Mẫu',
  taxCode: '0108992341',
  ownerFullName: 'Người Đại Diện',
  businessAddress: 'Hà Nội',
  industry: 'Bán lẻ thực phẩm, đồ uống',
  province: 'Hà Nội'
};

export const INITIAL_LEDGER_ENTRIES: BookEntry[] = [
  {
    id: 'entry-1',
    transactionDate: '2026-09-01',
    documentNumber: 'HD001250',
    description: 'Bán 10 set chè dưỡng nhan',
    transactionType: 'Doanh thu',
    paymentMethod: 'Chuyển khoản',
    amount: 2800000,
    partnerName: 'Nguyễn Văn A',
    partnerTaxCode: '',
    status: 'confirmed'
  }
];

export const INITIAL_IMPACT_METRICS: ImpactMetrics = {
  totalDocumentsProcessed: 24,
  confirmedEntries: 24,
  minutesSaved: 1180,
  estimatedCostSavedVND: 4500000,
  fieldsCorrected: 12,
  fieldsCorrectedByHumans: 12,
  workflowCompletionRate: 99.4
};

export const INITIAL_LEGAL_RULES: LegalRule[] = [
  {
    id: 'rule-1',
    title: 'Thông tư 88/2021/TT-BTC',
    summary: 'Hướng dẫn chế độ kế toán cho hộ kinh doanh, cá nhân kinh doanh.',
    category: 'Chế độ kế toán',
    effectiveDate: '01/01/2022',
    status: 'Đang có hiệu lực',
    appliesTo: 'Tất cả hộ kinh doanh nộp thuế theo phương pháp kê khai.',
    keyTakeaways: [
      'Bố trí người làm kế toán (không bắt buộc phải có chứng chỉ kế toán trưởng).',
      'Mở và ghi chép sổ kế toán (Sổ chi tiết doanh thu, chi phí).',
      'Lưu trữ hóa đơn, chứng từ tối thiểu 5 năm.'
    ],
    officialSource: 'Bộ Tài chính',
    officialSourceUrl: 'https://mof.gov.vn/'
  },
  {
    id: 'rule-2',
    title: 'Nghị định 123/2020/NĐ-CP',
    summary: 'Quy định về hóa đơn, chứng từ.',
    category: 'Hóa đơn điện tử',
    effectiveDate: '01/07/2022',
    status: 'Đang có hiệu lực',
    appliesTo: 'Hộ kinh doanh kê khai.',
    keyTakeaways: [
      'Bắt buộc sử dụng hóa đơn điện tử.',
      'Định dạng chuẩn XML theo quy định của cơ quan thuế.'
    ],
    officialSource: 'Chính phủ',
    officialSourceUrl: 'https://chinhphu.vn/'
  }
];

export const INITIAL_COMPLIANCE_TASKS: ComplianceTask[] = [
  {
    id: 'task-1',
    title: 'Nộp tờ khai thuế GTGT, TNCN quý 3/2026',
    description: 'Hộ kinh doanh nộp thuế theo phương pháp kê khai phải nộp tờ khai thuế quý 3.',
    period: 'Quý 3/2026',
    dueDate: '31/10/2026',
    status: 'urgent'
  }
];
