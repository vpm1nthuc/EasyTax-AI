export type NavigationTab = 'overview' | 'workflow' | 'ledger' | 'regulations' | 'impact';

export interface BusinessProfile {
  name: string;
  taxCode: string;
  industry: string;
  province: string;
}

export interface BookEntry {
  id: string;
  transactionDate: string;
  documentNumber: string;
  description: string;
  transactionType: 'Doanh thu' | 'Chi phí' | '';
  paymentMethod: 'Chuyển khoản' | 'Tiền mặt' | '';
  amount: number;
  partnerName: string;
  partnerTaxCode: string;
  status: 'confirmed' | 'draft';
}

export interface ImpactMetrics {
  totalDocumentsProcessed: number;
  minutesSaved: number;
  estimatedCostSavedVND: number;
  fieldsCorrectedByHumans: number;
  workflowCompletionRate: number;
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
  feedbackText: string;
  category: string;
  submittedAt: string;
}
