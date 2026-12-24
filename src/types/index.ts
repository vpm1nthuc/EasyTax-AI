import type { BusinessTaxCategory } from '../utils/taxEngine';

export type NavigationTab = 'home' | 'overview' | 'workflow' | 'ledger' | 'inventory' | 'regulations' | 'assistant' | 'feedback';

export type BusinessType = 'Bán hàng hóa' | 'Dịch vụ' | 'Sản xuất' | 'Khác';

export interface BusinessProfile {
  id?: string;
  businessName: string;
  taxCode: string;
  ownerFullName: string;
  businessAddress: string;
  industry: string;
  registrationNumber?: string;
  businessType?: BusinessType;
  // Aliases for compatibility
  name?: string;
  province?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** Các nhóm chi phí hợp lý của Mẫu S2c-HKD, Thông tư 152/2025/TT-BTC. */
export type ExpenseCategory = 'materials' | 'labour' | 'depreciation' | 'services' | 'interest' | 'other';

export interface BookEntry {
  id: string;
  transactionDate: string; // YYYY-MM-DD
  documentNumber: string;
  description: string;
  transactionType: 'Doanh thu' | 'Chi phí' | '';
  paymentMethod: 'Chuyển khoản' | 'Tiền mặt' | '';
  amount: number; // positive integer VND
  partnerName: string;
  partnerTaxCode: string;
  status: 'confirmed' | 'draft';
  source?: 'upload' | 'sample' | 'manual' | 'gemini';
  documentFingerprint?: string;
  /** Nhóm ngành nghề tính thuế, chỉ dùng cho doanh thu. */
  taxCategory?: BusinessTaxCategory;
  /** Nhóm chi phí, chỉ dùng cho chi phí. */
  expenseCategory?: ExpenseCategory;
  linkedComboId?: string;
  linkedComboName?: string;
  linkedComboQuantity?: number;
  isInventoryPurchase?: boolean;
  inventoryItemId?: string;
  inventoryItemName?: string;
  inventoryQuantity?: number;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface InventoryItem {
  id: string;
  name: string;
  unit: string;
  openingQuantity: number;
  minimumQuantity: number;
  isArchived?: boolean;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface InventoryMove {
  id: string;
  date: string;
  type: 'opening' | 'in' | 'out' | 'adjustment';
  materialId: string;
  materialName: string;
  unit: string;
  quantity: number;
  relatedDocumentId?: string;
  comboId?: string;
  comboName?: string;
  note?: string;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface ComboMaterial {
  materialId: string;
  name: string;
  unit: string;
  quantityPerCombo: number;
}

export interface ComboRecipe {
  id: string;
  name: string;
  sellingUnit: string;
  materials: ComboMaterial[];
  isArchived?: boolean;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface LegalRule {
  id: string;
  title: string;
  summary: string;
  category: string;
  effectiveDate: string;
  status: string;
  appliesTo: string;
  keyTakeaways: string[];
  officialSource: string;
  officialSourceUrl: string;
}

export interface ComplianceTask {
  id: string;
  title: string;
  description: string;
  period: string;
  dueDate: string;
  status: 'urgent' | 'completed' | 'pending';
}

export interface UserFeedback {
  id: string;
  rating: number;
  feedbackText?: string;
  comment?: string;
  category?: string;
  submittedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExportTemplate {
  code: 'S1a-HKD' | 'S2a-HKD' | 'S2c-HKD';
  name: string;
  applicableScenario: string;
}

export interface ExtractedCandidate {
  sourceSheetName: string;
  rowNumber: number;
  documentNumber: string;
  transactionDate: string;
  description: string;
  direction: 'credit' | 'debit' | 'unknown';
  transactionType: 'Doanh thu' | 'Chi phí' | '';
  paymentMethod: 'Chuyển khoản' | 'Tiền mặt' | '';
  amount: number;
  partnerName: string;
  partnerTaxCode: string;
  overallConfidence: number;
  fieldConfidence: Record<string, number>;
  warnings: string[];
  missingFields: string[];
  taxCategory?: BusinessTaxCategory;
  expenseCategory?: ExpenseCategory;
}

export interface StatementMetadata {
  bankName?: string;
  accountNumber?: string;
  statementPeriod?: string;
}

export interface DocumentExtractionResult {
  documentKind: 'single_document' | 'bank_statement' | 'transaction_list';
  statementMetadata?: StatementMetadata;
  sourceSheetName?: string;
  rowNumber?: number;
  transactionDate: string;
  documentNumber: string;
  description: string;
  direction?: 'credit' | 'debit' | 'unknown';
  transactionType: 'Doanh thu' | 'Chi phí' | '';
  paymentMethod: 'Chuyển khoản' | 'Tiền mặt' | '';
  amount: number;
  partnerName: string;
  partnerTaxCode: string;
  overallConfidence: number;
  fieldConfidence: Record<string, number>;
  warnings: string[];
  missingFields: string[];
  candidates?: ExtractedCandidate[];
}
