export type NavigationTab = 'home' | 'overview' | 'workflow' | 'ledger' | 'inventory' | 'regulations' | 'feedback' | 'impact';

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

export interface ImpactMetrics {
  id?: string;
  totalDocumentsProcessed: number;
  confirmedEntries: number;
  minutesSaved: number;
  estimatedCostSavedVND?: number;
  fieldsCorrected: number;
  fieldsCorrectedByHumans?: number;
  workflowCompletionRate: number;
  createdAt?: string;
  updatedAt?: string;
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
  id: string;
  templateId: string;
  templateCode: string;
  templateName: string;
  legalReferenceTitle: string;
  legalReferenceNumber: string;
  effectiveFrom: string;
  effectiveTo: string;
  officialSourceTitle: string;
  officialSourceUrl: string;
  reviewStatus: 'verified' | 'draft' | 'review_required';
  applicableScenario: string;
  requiredProfileFields: string[];
  requiredEntryFields: string[];
  groupingRule: 'daily' | 'monthly' | 'custom';
  layoutDefinition?: any;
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

export interface ExtractedField<T> {
  value: T;
  confidence: number;
}

export interface ExtractedTransaction {
  documentKind?: 'single_document' | 'bank_statement' | 'transaction_list';
  statementMetadata?: StatementMetadata;
  sourceSheetName?: string;
  rowNumber?: number;
  transactionDate: ExtractedField<string>;
  documentNumber: ExtractedField<string>;
  description: ExtractedField<string>;
  direction?: ExtractedField<'credit' | 'debit' | 'unknown'>;
  transactionType: ExtractedField<'Doanh thu' | 'Chi phí' | ''>;
  paymentMethod: ExtractedField<'Chuyển khoản' | 'Tiền mặt' | ''>;
  amount: ExtractedField<number>;
  partnerName: ExtractedField<string>;
  partnerTaxCode: ExtractedField<string>;
  overallConfidence: number;
  warnings: string[];
  missingFields: string[];
  fieldConfidence?: Record<string, number>;
  candidates?: any[];
}

export type SourceDocument = DocumentExtractionResult;
export type InventoryMoveType = 'opening' | 'in' | 'out' | 'adjustment';
export type NewInventoryMove = Omit<InventoryMove, 'id'> & { id?: string };
export type ComboRecipeInput = Omit<ComboRecipe, 'id'> & { id?: string };
export type InventoryItemInput = Omit<InventoryItem, 'id'> & { id?: string };

