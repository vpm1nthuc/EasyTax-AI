export type WorksheetGroupingRule = 'daily' | 'monthly' | 'quarterly' | 'yearly' | 'none';

export type TemplateReviewStatus = 'reviewed' | 'pending_review' | 'archived';

export interface TemplateColumnDef {
  key: string; // e.g. 'stt', 'transactionDate', 'documentNumber', 'description', 'amount', 'paymentMethod', 'notes', 'status'
  label: string; // e.g. 'Ngày, tháng', 'Số hiệu', 'Diễn giải', 'Số tiền'
  codeLabel?: string; // e.g. 'A', 'B', 'C', '1', '2'
  width: number; // e.g. 15, 25, 45, 20
  align: 'left' | 'center' | 'right';
  numFmt?: string; // e.g. '#,##0' or 'dd/mm/yyyy'
  isCurrency?: boolean;
  isDate?: boolean;
  formula?: string;
}

export interface TemplateVariableMapping {
  businessNamePlaceholder: string; // default '{ten_ho_kinh_doanh}'
  taxCodePlaceholder: string; // default '{ma_so_thue}'
  addressPlaceholder: string; // default '{dia_chi}'
  businessLocationPlaceholder: string; // default '{dia_diem_kd}'
  reportingPeriodPlaceholder: string; // default '{ky_ke_khai}'
  creationDatePlaceholder: string; // default '{ngay_lap_so}'
  representativePlaceholder: string; // default '{nguoi_dai_dien}'
}

export interface WorkbookLayoutDefinition {
  headerRows: {
    businessNameCell?: string; // e.g. 'A1'
    taxCodeCell?: string; // e.g. 'A2'
    addressCell?: string; // e.g. 'A3'
    businessLocationCell?: string; // e.g. 'B7'
    reportingPeriodCell?: string; // e.g. 'B8'
    templateCodeCell?: string; // e.g. 'C1' or 'D1' or 'E1'
    legalRefCell?: string; // e.g. 'C2' or 'D2' or 'E2'
    bookTitleCell?: string; // e.g. 'B6'
    bookTitleText?: string; // e.g. 'SỔ CHI TIẾT DOANH THU BÁN HÀNG HÓA, DỊCH VỤ'
  };
  tableLayout: {
    headerRowIndex: number; // 1-indexed row number of primary table header
    subHeaderRowIndex?: number; // for multi-tier headers
    codeRowIndex?: number; // row with column labels A, B, C, 1
    dataStartRowIndex: number; // row where transactions start
    columns: TemplateColumnDef[];
    hasTotalRow: boolean;
    totalRowLabel: string; // e.g. 'Tổng cộng' or 'Tổng cộng (3)'
    totalFormulaColumnKeys: string[]; // e.g. ['amount']
  };
  footerLayout?: {
    dateCell?: string; // e.g. 'D17' or 'C17'
    datePrefix?: string; // e.g. 'Ngày ... tháng ... năm ...'
    representativeTitleCell?: string;
    representativeTitleText?: string;
    signNotesCell?: string;
    signNotesText?: string;
  };
}

export interface FontStyleDefinition {
  fontFamily: string; // e.g. 'Times New Roman'
  bodyFontSize: number; // e.g. 13
  titleFontSize: number; // e.g. 14
  headerFontSize: number; // e.g. 13
  codeFontSize?: number; // e.g. 11
  hasThinBorder: boolean;
}

export interface ValidationRule {
  id: string;
  name: string;
  description: string;
  severity: 'error' | 'warning';
}

export interface AccountingTemplateDefinition {
  templateId: string; // unique ID, e.g. 's1a-hkd-tt152'
  templateCode: string; // Official symbol, e.g. 'Mẫu số S1a-HKD'
  templateName: string; // Full Vietnamese name, e.g. 'Sổ chi tiết doanh thu bán hàng hóa, dịch vụ'
  legalReferenceTitle: string; // Circular title, e.g. 'Thông tư số 152/2025/TT-BTC ngày 31 tháng 12 năm 2025 của Bộ trưởng Bộ Tài chính'
  legalReferenceNumber: string; // '152/2025/TT-BTC' or '88/2021/TT-BTC'
  effectiveFrom: string; // ISO date '2026-01-01'
  effectiveTo?: string;
  sourceTitle: string; // Official portal title
  sourceUrl: string; // Official portal link
  reviewStatus: TemplateReviewStatus;
  isActive: boolean;
  isConfigured: boolean; // True if layout is defined and ready for export
  applicableTaxScenarios: string[];
  requiredProfileFields: string[];
  requiredDataFields: string[];
  worksheetGroupingRule: WorksheetGroupingRule;
  workbookLayoutDefinition: WorkbookLayoutDefinition;
  fontStyleDefinition: FontStyleDefinition;
  validationRules: ValidationRule[];
  variableMapping?: TemplateVariableMapping;
  notes?: string;
}
