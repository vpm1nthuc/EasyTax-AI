import React, { useEffect, useState, useRef } from 'react';
import { 
  BusinessProfile, 
  BookEntry, 
  ExpenseCategory,
  InventoryMove,
  NavigationTab, 
  ExtractedCandidate, 
  StatementMetadata,
  ComboRecipe,
  InventoryItem 
} from '../../types';
import { 
  UploadCloud, 
  CheckCircle, 
  AlertCircle, 
  FileText, 
  Sparkles, 
  Loader2, 
  ArrowRight, 
  FileSpreadsheet, 
  Eye, 
  BookOpen, 
  AlertTriangle,
  Layers,
  HelpCircle,
  FileCheck,
  RefreshCw,
  LogIn
} from 'lucide-react';
import { formatVND } from '../../utils/formatters';
import { checkSupportedFileType, parseExcelTransactions } from '../../utils/documentParser';
import { validateConfirmedEntry } from '../../utils/validation';
import { EXPENSE_CATEGORIES } from '../../services/excelExportService';
import { HOUSEHOLD_TAX_RATES, TAX_CATEGORY_IDS, defaultTaxCategory } from '../../utils/taxEngine';
import { getRefreshedIdToken, isFirebaseConfigured, loginWithGoogle, getFirebaseErrorMessage } from '../../lib/firebase';
import { dataService } from '../../services/dataService';

interface DocumentWorkflowProps {
  currentProfile: BusinessProfile;
  /** Chứng từ mở lại từ sổ để sửa. */
  initialEntry?: BookEntry | null;
  isLocal?: boolean;
  /** Máy chủ cho đọc chứng từ bằng AI mà không cần đăng nhập (chạy trên máy cá nhân). */
  hasOpenAi?: boolean;
  onEntryAdded: (entry: BookEntry) => void;
  onNavigate: (tab: NavigationTab) => void;
  onShowToast: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
  combos?: ComboRecipe[];
  inventoryItems?: InventoryItem[];
}

/** Dưới mức này thì nhắc người dùng xem lại giá trị. */
const REVIEW_BELOW = 80;

/** Nói rõ giá trị đã được đối chiếu hay còn cần xem lại, thay cho một con số phần trăm. */
function ConfidenceNote({ value, source }: { value?: number; source: string }) {
  if (value === undefined) return null;
  if (value < REVIEW_BELOW) {
    return <span className="text-[10px] text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded font-semibold">Cần kiểm tra</span>;
  }
  if (source === 'gemini' && value >= 95) {
    return <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-semibold">Đã đối chiếu khớp</span>;
  }
  return null;
}

export const DocumentWorkflow: React.FC<DocumentWorkflowProps> = ({
  currentProfile,
  initialEntry = null,
  isLocal = false,
  hasOpenAi = false,
  onEntryAdded,
  onNavigate,
  onShowToast,
  combos = [],
  inventoryItems = [],
}) => {
  const [step, setStep] = useState<number>(initialEntry ? 2 : 1);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);

  // File memory preview
  const [filePreview, setFilePreview] = useState<{
    name: string;
    size: number;
    type: string;
    url?: string;
  } | null>(null);

  // Result kind: single_document or bank_statement
  const [documentKind, setDocumentKind] = useState<'single_document' | 'bank_statement'>('single_document');
  const [statementMeta, setStatementMeta] = useState<StatementMetadata | null>(null);

  // Multi-row candidates for bank statement
  const [candidates, setCandidates] = useState<ExtractedCandidate[]>([]);
  const [activeCandidateIndex, setActiveCandidateIndex] = useState<number | null>(null);
  const [resultSummary, setResultSummary] = useState('');
  const [entrySource, setEntrySource] = useState<BookEntry['source']>(initialEntry?.source || 'manual');
  const [selectedCandidateIndices, setSelectedCandidateIndices] = useState<number[]>([]);

  // Currently reviewed single entry (or active row from table)
  const [activeEntry, setActiveEntry] = useState<Partial<BookEntry>>(initialEntry || {
    transactionDate: '',
    documentNumber: '',
    description: '',
    transactionType: '',
    paymentMethod: 'Chuyển khoản',
    amount: 0,
    partnerName: '',
    partnerTaxCode: '',
    status: 'draft',
  });

  const [fieldConfidences, setFieldConfidences] = useState<Record<string, number>>({});
  const [warnings, setWarnings] = useState<string[]>([]);
  const [statementWarnings, setStatementWarnings] = useState<string[]>([]);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  // Inventory & combo integration
  const [selectedComboId, setSelectedComboId] = useState<string>(initialEntry?.linkedComboId || '');
  const [comboQuantity, setComboQuantity] = useState<number>(initialEntry?.linkedComboQuantity || 1);
  const [isInventoryPurchase, setIsInventoryPurchase] = useState<boolean>(initialEntry?.isInventoryPurchase || false);
  const [selectedInventoryItemId, setSelectedInventoryItemId] = useState<string>(initialEntry?.inventoryItemId || '');
  const [inventoryItemQuantity, setInventoryItemQuantity] = useState<number>(initialEntry?.inventoryQuantity || 1);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const defaultCategory = defaultTaxCategory(currentProfile.businessType);

  const resetInventoryLinks = () => {
    setSelectedComboId('');
    setComboQuantity(1);
    setIsInventoryPurchase(false);
    setSelectedInventoryItemId('');
    setInventoryItemQuantity(1);
  };

  const previewUrl = filePreview?.url;
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handleSampleStatement = async () => {
    const response = await fetch(`${import.meta.env.BASE_URL}sao-ke-mau.csv`);
    if (!response.ok) {
      setErrorMsg('Không tải được tệp sao kê mẫu.');
      return;
    }
    await handleFile(new File([await response.blob()], 'sao-ke-mau.csv', { type: 'text/csv' }));
  };

  // Process File Upload
  const handleFile = async (file: File) => {
    setErrorMsg(null);
    setNeedsReauth(false);

    // Validate size (max 10MB)
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Kích thước tệp vượt quá giới hạn cho phép (tối đa 10MB).');
      return;
    }

    // Validate type (.doc rejection)
    const typeCheck = checkSupportedFileType(file.name);
    if (!typeCheck.supported) {
      setErrorMsg(typeCheck.error || 'Định dạng tệp không được hỗ trợ.');
      return;
    }

    // Create browser memory preview (do not persist raw bytes)
    const previewUrl = file.type.startsWith('image/') || file.type === 'application/pdf'
      ? URL.createObjectURL(file)
      : undefined;

    setFilePreview({
      name: file.name,
      size: file.size,
      type: file.type,
      url: previewUrl,
    });

    setIsProcessing(true);

    // Read file bytes
    const arrayBuffer = await file.arrayBuffer();
    const isExcelOrCsv = /\.(xlsx|xls|csv)$/i.test(file.name);

    // Deterministic parsing for Excel & CSV bank statements (works completely offline / demo)
    if (isExcelOrCsv) {
      try {
        const parsed = parseExcelTransactions(arrayBuffer);
        if (parsed.candidates.length > 0) {
          handleExtractionSuccess(parsed, 'upload');
          setIsProcessing(false);
          return;
        }
      } catch (e: any) {
        console.warn('Deterministic excel parse warning:', e);
      }
    }

    // If text / image / PDF or excel needing Gemini
    try {
      // Get fresh Firebase token
      const token = await getRefreshedIdToken();
      if (!token && !hasOpenAi) {
        setIsProcessing(false);
        setNeedsReauth(true);
        setErrorMsg(
          isLocal
            ? 'Ảnh, PDF và DOCX do AI trên máy chủ đọc nên cần đăng nhập. Khi dùng thử, bạn vẫn nhập được sao kê Excel, CSV hoặc nhập tay.'
            : 'Để AI đọc chứng từ, vui lòng đăng nhập tài khoản Google.'
        );
        return;
      }

      // Convert to Base64
      const bytes = new Uint8Array(arrayBuffer);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Data = window.btoa(binary);

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch('/api/extract-document', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fileName: file.name,
          fileMimeType: file.type,
          base64Data,
          owner: {
            businessName: currentProfile.businessName,
            ownerFullName: currentProfile.ownerFullName,
            taxCode: currentProfile.taxCode,
          },
        }),
      });

      if (response.status === 401) {
        setNeedsReauth(true);
        setErrorMsg('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        setIsProcessing(false);
        return;
      }

      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After') || '60';
        setErrorMsg(`Đã đạt giới hạn yêu cầu (5 lần/5 phút). Vui lòng thử lại sau ${retryAfter} giây.`);
        setIsProcessing(false);
        return;
      }

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Máy chủ xử lý chứng từ gặp lỗi.');
      }

      handleExtractionSuccess(result.data, 'gemini');
    } catch (err: any) {
      console.error('Extract error:', err);
      setErrorMsg(err.message || 'Lỗi khi gửi chứng từ lên máy chủ. Vui lòng thử lại sau hoặc nhập liệu thủ công.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReauth = async () => {
    try {
      await loginWithGoogle();
      setNeedsReauth(false);
      setErrorMsg('');
      onShowToast('success', 'Đã đăng nhập', 'Tài khoản Google đã kết nối. Hãy tải chứng từ lên để AI xử lý.');
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return;
      }
      setErrorMsg(getFirebaseErrorMessage(err));
    }
  };

  const handleExtractionSuccess = (data: any, source: 'upload' | 'gemini') => {
    setEntrySource(source);
    setActiveCandidateIndex(null);
    resetInventoryLinks();
    const isStatement = data.documentKind === 'bank_statement' || data.documentKind === 'transaction_list';
    setDocumentKind(isStatement ? 'bank_statement' : 'single_document');
    setStatementMeta(data.statementMetadata || null);
    setStatementWarnings(data.extractionWarnings || []);

    if (!isStatement && data.candidates?.[0]) {
      // Tệp một giao dịch: các trường nằm trong phần tử đầu tiên.
      data = { ...data.candidates[0], ...data };
    }

    if (isStatement && data.candidates && data.candidates.length > 0) {
      setCandidates(data.candidates);
      setSelectedCandidateIndices(data.candidates.map((_: any, idx: number) => idx)); // select all by default
    } else {
      setCandidates([]);
      // Single document
      setActiveEntry({
        transactionDate: data.transactionDate || '',
        documentNumber: data.documentNumber || '',
        description: data.description || '',
        transactionType: data.transactionType || '',
        paymentMethod: data.paymentMethod || '',
        amount: data.amount || 0,
        partnerName: data.partnerName || '',
        partnerTaxCode: data.partnerTaxCode || '',
        status: 'draft',
      });
      setFieldConfidences(data.fieldConfidence || {});
      setWarnings(data.warnings || []);
      setMissingFields(data.missingFields || []);
    }

    setStep(2);
    if (!isStatement) {
      checkDuplicate(data.transactionDate, data.documentNumber, data.amount, data.description);
    }
  };

  const populateFormFromCandidate = (cand: ExtractedCandidate, index: number) => {
    setActiveCandidateIndex(index);
    setActiveEntry({
      transactionDate: cand.transactionDate || '',
      documentNumber: cand.documentNumber || '',
      description: cand.description || '',
      transactionType: cand.transactionType || '',
      paymentMethod: cand.paymentMethod || '',
      amount: cand.amount || 0,
      partnerName: cand.partnerName || '',
      partnerTaxCode: cand.partnerTaxCode || '',
      taxCategory: cand.taxCategory,
      expenseCategory: cand.expenseCategory,
      status: 'draft',
    });
    setFieldConfidences(cand.fieldConfidence || {});
    setWarnings(cand.warnings || []);
    setMissingFields(cand.missingFields || []);
    checkDuplicate(cand.transactionDate, cand.documentNumber, cand.amount, cand.description);
  };

  // Ghi phần vừa sửa trở lại bảng sao kê, chưa vào sổ.
  const handleUpdateCandidate = () => {
    if (activeCandidateIndex === null) return;
    setCandidates((prev) =>
      prev.map((cand, i) =>
        i === activeCandidateIndex
          ? {
              ...cand,
              transactionDate: activeEntry.transactionDate || '',
              documentNumber: activeEntry.documentNumber || '',
              description: activeEntry.description || '',
              transactionType: activeEntry.transactionType || '',
              paymentMethod: activeEntry.paymentMethod || '',
              amount: activeEntry.amount || 0,
              partnerName: activeEntry.partnerName || '',
              partnerTaxCode: activeEntry.partnerTaxCode || '',
              taxCategory: activeEntry.taxCategory,
              expenseCategory: activeEntry.expenseCategory,
              // Người dùng đã xem và sửa dòng này nên không cần nhắc nữa.
              fieldConfidence: {},
              warnings: [],
            }
          : cand
      )
    );
    setActiveCandidateIndex(null);
    setDuplicateWarning(null);
  };

  const checkDuplicate = async (date?: string, docNum?: string, amount?: number, desc?: string) => {
    if (!date || !amount) return;
    try {
      const dup = await dataService.checkDuplicateEntry({
        transactionDate: date,
        documentNumber: docNum || '',
        amount,
        description: desc || '',
      });
      if (dup.isDuplicate) {
        setDuplicateWarning(`Cảnh báo: Đã có chứng từ trùng khớp trong sổ hạch toán (${dup.existingEntry?.documentNumber} - ${formatVND(dup.existingEntry?.amount || 0)}).`);
      } else {
        setDuplicateWarning(null);
      }
    } catch (e) {
      // ignore
    }
  };

  // Direct Manual Entry (Bypassing upload if needed)
  const handleStartManualEntry = () => {
    setActiveEntry({
      transactionDate: new Date().toISOString().split('T')[0],
      documentNumber: '',
      description: '',
      transactionType: 'Doanh thu',
      paymentMethod: 'Chuyển khoản',
      amount: 0,
      partnerName: '',
      partnerTaxCode: '',
      status: 'draft',
    });
    setDocumentKind('single_document');
    setCandidates([]);
    setEntrySource('manual');
    setDuplicateWarning(null);
    resetInventoryLinks();
    setFieldConfidences({});
    setWarnings([]);
    setMissingFields([]);
    setStep(2);
  };

  // Confirm Single Entry & Post to Book
  const handleSaveActiveEntry = async (status: 'confirmed' | 'draft') => {
    try {
      const isRevenue = activeEntry.transactionType === 'Doanh thu';
      const isExpense = activeEntry.transactionType === 'Chi phí';
      const combo = isRevenue ? combos.find((c) => c.id === selectedComboId) : undefined;
      const item =
        isExpense && isInventoryPurchase
          ? inventoryItems.find((i) => i.id === selectedInventoryItemId)
          : undefined;
      if (isExpense && isInventoryPurchase && !item && status === 'confirmed') {
        throw new Error('Hãy chọn vật liệu nhập kho, hoặc bỏ chọn ô nhập kho.');
      }

      const entry: BookEntry = {
        id: activeEntry.id || `ent_${Date.now()}`,
        transactionDate: activeEntry.transactionDate || '',
        documentNumber: (activeEntry.documentNumber || '').trim() || `CT-${Date.now().toString().slice(-6)}`,
        description: (activeEntry.description || '').trim(),
        transactionType: activeEntry.transactionType || '',
        paymentMethod: activeEntry.paymentMethod || '',
        amount: Math.max(0, Math.round(Number(activeEntry.amount) || 0)),
        partnerName: activeEntry.partnerName || '',
        partnerTaxCode: activeEntry.partnerTaxCode || '',
        status,
        source: entrySource,
        createdAt: activeEntry.createdAt,
        ...(isRevenue ? { taxCategory: activeEntry.taxCategory || defaultCategory } : {}),
        ...(isExpense
          ? { expenseCategory: activeEntry.expenseCategory || (item ? 'materials' : 'other') }
          : {}),
        ...(combo
          ? {
              linkedComboId: combo.id,
              linkedComboName: combo.name,
              linkedComboQuantity: comboQuantity,
            }
          : {}),
        ...(item
          ? {
              isInventoryPurchase: true,
              inventoryItemId: item.id,
              inventoryItemName: item.name,
              inventoryQuantity: inventoryItemQuantity,
            }
          : {}),
      };

      const moves: InventoryMove[] = [
        ...(combo?.materials || []).map((mat) => ({
          id: '',
          date: entry.transactionDate,
          type: 'out' as const,
          materialId: mat.materialId,
          materialName: mat.name,
          unit: mat.unit,
          quantity: mat.quantityPerCombo * comboQuantity,
          relatedDocumentId: entry.documentNumber,
          comboId: combo!.id,
          comboName: combo!.name,
          note: `Xuất kho theo chứng từ ${entry.documentNumber}`,
        })),
        ...(item
          ? [
              {
                id: '',
                date: entry.transactionDate,
                type: 'in' as const,
                materialId: item.id,
                materialName: item.name,
                unit: item.unit,
                quantity: inventoryItemQuantity,
                relatedDocumentId: entry.documentNumber,
                note: `Nhập kho theo chứng từ ${entry.documentNumber}`,
              },
            ]
          : []),
      ];

      const saved = await dataService.saveBookEntry(entry, moves);
      onEntryAdded(saved);

      if (status === 'confirmed') {
        setResultSummary(`Chứng từ ${saved.documentNumber} đã được ghi vào sổ.`);
        setStep(3);
      } else {
        onShowToast('info', 'Đã lưu bản nháp', `Mở lại ${saved.documentNumber} trong Sổ kế toán để hoàn thiện.`);
        onNavigate('ledger');
      }
    } catch (err: any) {
      onShowToast('warning', 'Chưa thể ghi sổ', err.message || 'Vui lòng kiểm tra lại các trường bắt buộc.');
    }
  };

  // Batch Post Selected Rows from Bank Statement
  const handleBatchPostStatement = async () => {
    if (selectedCandidateIndices.length === 0) {
      onShowToast('warning', 'Chưa chọn dòng nào', 'Vui lòng chọn ít nhất một dòng giao dịch để ghi sổ.');
      return;
    }

    setIsProcessing(true);
    const counts = { confirmed: 0, draft: 0, duplicate: 0, failed: 0 };
    const batchId = Date.now();
    const known = await dataService.loadConfirmedFingerprints();

    for (const idx of selectedCandidateIndices) {
      const cand = candidates[idx];
      if (!cand) continue;
      const entry: BookEntry = {
        id: `ent_batch_${batchId}_${idx}`,
        transactionDate: cand.transactionDate,
        documentNumber: cand.documentNumber,
        description: cand.description,
        transactionType: cand.transactionType,
        paymentMethod: cand.paymentMethod,
        amount: cand.amount,
        partnerName: cand.partnerName,
        partnerTaxCode: cand.partnerTaxCode,
        status: 'draft',
        source: entrySource,
        ...(cand.transactionType === 'Doanh thu'
          ? { taxCategory: cand.taxCategory || defaultCategory }
          : {}),
        ...(cand.transactionType === 'Chi phí'
          ? { expenseCategory: cand.expenseCategory || 'other' }
          : {}),
      };
      // Dòng có số tiền không khớp số dư hoặc tổng cộng thì để nháp cho người dùng xem lại.
      const amountInDoubt = (cand.fieldConfidence.amount ?? 100) < REVIEW_BELOW;
      if (!amountInDoubt && validateConfirmedEntry(entry).isValid) entry.status = 'confirmed';

      try {
        const fingerprint = await dataService.fingerprint(entry);
        if (known.has(fingerprint)) {
          counts.duplicate++;
          continue;
        }
        const saved = await dataService.saveBookEntry(entry);
        if (saved.status === 'confirmed') known.set(fingerprint, saved);
        onEntryAdded(saved);
        counts[entry.status]++;
      } catch (e) {
        console.warn('Batch post error:', e);
        counts.failed++;
      }
    }

    setIsProcessing(false);
    if (counts.failed > 0 && counts.confirmed + counts.draft === 0) {
      onShowToast('warning', 'Chưa ghi được dòng nào', 'Kiểm tra kết nối rồi thử lại.');
      return;
    }
    setResultSummary(
      [
        `Đã ghi sổ ${counts.confirmed} giao dịch.`,
        counts.draft > 0 && `${counts.draft} dòng cần xem lại được lưu nháp, mở Sổ kế toán để hoàn thiện.`,
        counts.duplicate > 0 && `Bỏ qua ${counts.duplicate} dòng đã có trong sổ.`,
        counts.failed > 0 && `${counts.failed} dòng bị lỗi, chưa lưu.`,
      ]
        .filter(Boolean)
        .join(' ')
    );
    setStep(3);
  };

  return (
    <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sm:p-10 animate-fadeIn min-h-[520px] space-y-6">
      {/* Step Indicator */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-6">
        {[1, 2, 3].map((s) => (
          <div key={s} className="flex flex-col items-center gap-1.5 flex-1 relative">
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm transition-all ${
                step === s
                  ? 'bg-[#0B5AA7] text-white shadow-md'
                  : step > s
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-400'
              }`}
            >
              {step > s ? <CheckCircle className="w-5 h-5" /> : s}
            </div>
            <span
              className={`text-xs font-semibold ${
                step >= s ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              {s === 1 ? '1. Tải chứng từ' : s === 2 ? '2. Kiểm tra & Hiệu chỉnh' : '3. Đã ghi sổ'}
            </span>
          </div>
        ))}
      </div>

      {/* STEP 1: UPLOAD & SAMPLES */}
      {step === 1 && (
        <div className="space-y-6 animate-fadeIn">
          {/* Error / Reauth Alert */}
          {errorMsg && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Không thể xử lý chứng từ</p>
                  <p className="text-xs text-red-600 mt-0.5">{errorMsg}</p>
                </div>
              </div>
              {needsReauth && isFirebaseConfigured() && (
                <button
                  onClick={handleReauth}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Đăng nhập lại
                </button>
              )}
            </div>
          )}

          {/* Drag and Drop Zone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                handleFile(e.dataTransfer.files[0]);
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-300 hover:border-[#0B5AA7] hover:bg-blue-50/30 rounded-2xl p-10 bg-[#F4F7FA] flex flex-col items-center justify-center cursor-pointer transition-all group text-center"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,.csv,.txt,.docx,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ''; // chọn lại cùng một tệp vẫn chạy
                if (file) handleFile(file);
              }}
            />
            <div className="w-16 h-16 rounded-full bg-white shadow-sm flex items-center justify-center text-[#0B5AA7] group-hover:scale-110 transition-transform mb-3">
              <UploadCloud className="w-8 h-8" />
            </div>
            <p className="text-base font-bold text-slate-800">
              Kéo thả hóa đơn, chứng từ hoặc bảng sao kê vào đây
            </p>
            <p className="text-xs text-slate-500 mt-1">
              hoặc <span className="text-[#0B5AA7] font-semibold underline">nhấp chuột để chọn tệp</span> từ máy tính của bạn
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 text-[11px] text-slate-500">
              <span className="px-2 py-0.5 bg-white rounded border border-slate-200 font-medium">Hóa đơn điện tử PDF</span>
              <span className="px-2 py-0.5 bg-white rounded border border-slate-200 font-medium">Ảnh chụp JPG / PNG</span>
              <span className="px-2 py-0.5 bg-white rounded border border-slate-200 font-medium">Sao kê ngân hàng XLSX / CSV</span>
              <span className="px-2 py-0.5 bg-white rounded border border-slate-200 font-medium">Phiếu thu/chi DOCX</span>
            </div>
          </div>

          {/* Manual Entry Alternative & Statutory Guidance */}
          <div className="bg-[#F4F7FA] rounded-2xl p-5 border border-[#D9E2EC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-[#1F2937]">Hoặc nhập chứng từ trực tiếp vào sổ</h4>
              <p className="text-xs text-[#64748B]">
                Nếu chưa có ảnh chụp hoặc tệp chứng từ số, bạn có thể nhập tay thông tin rồi ghi sổ.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
            {isLocal && (
              <button
                type="button"
                onClick={handleSampleStatement}
                className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-[#D9E2EC] rounded-xl text-xs font-bold text-[#0B5AA7] cursor-pointer flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Thử với sao kê mẫu</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleStartManualEntry}
              className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-[#D9E2EC] rounded-xl text-xs font-bold text-[#0B5AA7] transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0 shadow-xs"
            >
              <BookOpen className="w-4 h-4 text-[#0B5AA7]" />
              <span>Nhập tay chứng từ</span>
            </button>
            </div>
          </div>

          {/* Loading state overlay */}
          {isProcessing && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 animate-fadeIn">
              <div className="bg-white rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-3 max-w-xs text-center border border-slate-200">
                <Loader2 className="w-8 h-8 text-[#0B5AA7] animate-spin" />
                <h4 className="font-bold text-slate-900 text-base">Đang đọc chứng từ...</h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Ảnh và PDF có thể mất vài giây.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: REVIEW & EDIT */}
      {step === 2 && (
        <div className="space-y-6 animate-fadeIn">
          {/* Top Notification Banner */}
          <div className="bg-blue-50 border border-blue-200 text-blue-950 p-4 rounded-xl text-xs sm:text-sm flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-[#0B5AA7] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">
                {activeEntry.id ? 'Sửa chứng từ trong sổ' : entrySource === 'manual' ? 'Nhập chứng từ' : 'Kiểm tra trước khi ghi sổ'}
              </p>
              <p className="text-blue-800 text-xs leading-relaxed">
                {entrySource === 'gemini' ? 'AI có thể đọc nhầm. Hãy so từng trường với chứng từ gốc.' : 'Các trường có dấu * là bắt buộc.'}
              </p>
            </div>
          </div>

          {/* Duplicate Warning */}
          {duplicateWarning && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 p-3.5 rounded-xl text-xs flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{duplicateWarning}</span>
            </div>
          )}

          {/* Case A: Multi-row Bank Statement Mode */}
          {documentKind === 'bank_statement' && candidates.length > 0 && (
            <div className="space-y-4 border border-slate-200 rounded-xl p-4 bg-slate-50/50">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[#0F8B8D]" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Bảng sao kê ngân hàng ({candidates.length} giao dịch)
                    </h3>
                  </div>
                  {statementMeta?.bankName && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      {statementMeta.bankName} {statementMeta.accountNumber ? `• STK: ${statementMeta.accountNumber}` : ''}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">
                    Đã chọn {selectedCandidateIndices.length}/{candidates.length} dòng
                  </span>
                  <button
                    onClick={() => {
                      if (selectedCandidateIndices.length === candidates.length) {
                        setSelectedCandidateIndices([]);
                      } else {
                        setSelectedCandidateIndices(candidates.map((_, i) => i));
                      }
                    }}
                    className="text-xs font-semibold text-[#0B5AA7] hover:underline cursor-pointer"
                  >
                    {selectedCandidateIndices.length === candidates.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                  </button>
                </div>
              </div>

              {statementWarnings.length > 0 && (
                <ul className="bg-amber-50 border border-amber-300 text-amber-900 p-3 rounded-lg text-xs space-y-1">
                  {statementWarnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              )}

              {/* Candidates Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5 w-8 text-center">#</th>
                      <th className="p-2.5">Ngày GD</th>
                      <th className="p-2.5">Số hiệu</th>
                      <th className="p-2.5">Nội dung / Diễn giải</th>
                      <th className="p-2.5 text-center">Hướng tiền</th>
                      <th className="p-2.5 text-right">Số tiền (VND)</th>
                      <th className="p-2.5 text-center">Phân loại</th>
                      <th className="p-2.5 text-center">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {candidates.map((cand, idx) => {
                      const isSelected = selectedCandidateIndices.includes(idx);
                      const isCredit = cand.direction === 'credit';
                      return (
                        <tr
                          key={idx}
                          className={`hover:bg-blue-50/50 transition-colors ${
                            isSelected ? 'bg-blue-50/20' : ''
                          }`}
                        >
                          <td className="p-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedCandidateIndices([...selectedCandidateIndices, idx]);
                                } else {
                                  setSelectedCandidateIndices(selectedCandidateIndices.filter((i) => i !== idx));
                                }
                              }}
                              className="rounded text-[#0B5AA7] cursor-pointer"
                            />
                          </td>
                          <td className="p-2.5 font-medium text-slate-900">{cand.transactionDate}</td>
                          <td className="p-2.5 text-slate-600 font-mono text-[11px]">{cand.documentNumber}</td>
                          <td className="p-2.5 text-slate-800 max-w-[220px] truncate" title={cand.description}>
                            {cand.description}
                          </td>
                          <td className="p-2.5 text-center">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                isCredit ? 'bg-teal-100 text-teal-800' : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isCredit ? 'Tiền vào' : 'Tiền ra'}
                            </span>
                          </td>
                          <td className={`p-2.5 text-right font-bold ${isCredit ? 'text-teal-700' : 'text-amber-700'}`}>
                            {formatVND(cand.amount)}
                          </td>
                          <td className="p-2.5 text-center">
                            {cand.transactionType ? (
                              <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-semibold text-[10px]">
                                {cand.transactionType}
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-300 rounded text-[10px]">
                                Cần phân loại
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              onClick={() => populateFormFromCandidate(cand, idx)}
                              className="text-[#0B5AA7] hover:underline font-semibold text-[11px] cursor-pointer flex items-center justify-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" /> Sửa
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Batch Action Bar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                <p className="text-xs text-slate-500">
                  Chọn các dòng cần ghi sổ và nhấn ghi sổ hàng loạt, hoặc bấm Sửa để chỉnh từng dòng trước.
                </p>
                <button
                  onClick={handleBatchPostStatement}
                  disabled={isProcessing}
                  className="disabled:opacity-60 w-full sm:w-auto px-5 py-2.5 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <CheckCircle className="w-4 h-4" />
                  Ghi sổ {selectedCandidateIndices.length} dòng đã chọn
                </button>
              </div>
            </div>
          )}

          {(warnings.length > 0 && (documentKind === 'single_document' || activeCandidateIndex !== null)) && (
            <ul className="bg-amber-50 border border-amber-200 text-amber-900 p-3.5 rounded-xl text-xs list-disc pl-8">
              {warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}

          {/* Form Editor: Used for single document or for editing active row */}
          {(documentKind === 'single_document' || activeCandidateIndex !== null) && <div className="border border-slate-200 rounded-2xl p-6 bg-white space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-[#0B5AA7]" />
                {activeCandidateIndex !== null ? `Sửa dòng ${activeCandidateIndex + 1} của sao kê` : 'Thông tin chứng từ'}
              </h3>
              <span className="text-xs text-slate-400">Tất cả các trường đều có thể sửa đổi</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Ngày hạch toán */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="entry-field-1" className="text-xs font-bold text-slate-700 uppercase">
                    Ngày hạch toán <span className="text-red-500">*</span>
                  </label>
                  <ConfidenceNote value={fieldConfidences.transactionDate} source={entrySource} />
                </div>
                <input id="entry-field-1"
                  type="date"
                  value={activeEntry.transactionDate || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, transactionDate: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              {/* Số chứng từ */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="entry-field-2" className="text-xs font-bold text-slate-700 uppercase">
                    Số hiệu chứng từ <span className="text-red-500">*</span>
                  </label>
                  <ConfidenceNote value={fieldConfidences.documentNumber} source={entrySource} />
                </div>
                <input id="entry-field-2"
                  type="text"
                  placeholder="Ví dụ: HĐ0012, UNC-01..."
                  value={activeEntry.documentNumber || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, documentNumber: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              {/* Diễn giải */}
              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="entry-field-3" className="text-xs font-bold text-slate-700 uppercase">
                    Nội dung diễn giải <span className="text-red-500">*</span>
                  </label>
                  <ConfidenceNote value={fieldConfidences.description} source={entrySource} />
                </div>
                <input id="entry-field-3"
                  type="text"
                  placeholder="Nội dung giao dịch kinh tế phát sinh"
                  value={activeEntry.description || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, description: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              {/* Số tiền */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="entry-field-4" className="text-xs font-bold text-slate-700 uppercase">
                    Số tiền (VND) <span className="text-red-500">*</span>
                  </label>
                  <ConfidenceNote value={fieldConfidences.amount} source={entrySource} />
                </div>
                <input id="entry-field-4"
                  type="number"
                  placeholder="0"
                  min="0"
                  value={activeEntry.amount || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, amount: Number(e.target.value) })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              {/* Loại giao dịch */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="entry-field-5" className="text-xs font-bold text-slate-700 uppercase">
                    Loại giao dịch <span className="text-red-500">*</span>
                  </label>
                  {(!activeEntry.transactionType || (fieldConfidences.transactionType && fieldConfidences.transactionType < REVIEW_BELOW)) && (
                    <span className="text-[10px] text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded font-semibold">
                      Cần xác nhận
                    </span>
                  )}
                </div>
                <select id="entry-field-5"
                  value={activeEntry.transactionType || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, transactionType: e.target.value as any })}
                  className={`w-full p-2.5 rounded-xl border text-sm font-semibold focus:outline-none ${
                    !activeEntry.transactionType
                      ? 'border-amber-400 bg-amber-50/50'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  <option value="">-- Vui lòng chọn loại giao dịch --</option>
                  <option value="Doanh thu">Doanh thu (Thu tiền)</option>
                  <option value="Chi phí">Chi phí (Chi tiền)</option>
                </select>
              </div>

              {/* Hình thức thanh toán */}
              <div className="space-y-1.5">
                <label htmlFor="entry-field-6" className="text-xs font-bold text-slate-700 uppercase">
                  Hình thức thanh toán <span className="text-red-500">*</span>
                </label>
                <select id="entry-field-6"
                  value={activeEntry.paymentMethod || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, paymentMethod: e.target.value as any })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                >
                  <option value="">-- Chọn hình thức thanh toán --</option>
                  <option value="Chuyển khoản">Chuyển khoản</option>
                  <option value="Tiền mặt">Tiền mặt</option>
                </select>
              </div>

              {/* Nhóm tính thuế hoặc nhóm chi phí */}
              {activeEntry.transactionType && (
                <div className="space-y-1.5">
                  <label htmlFor="entry-group" className="text-xs font-bold text-slate-700 uppercase">
                    {activeEntry.transactionType === 'Doanh thu' ? 'Nhóm ngành nghề tính thuế' : 'Nhóm chi phí'}
                  </label>
                  {activeEntry.transactionType === 'Doanh thu' ? (
                    <select
                      id="entry-group"
                      value={activeEntry.taxCategory || defaultCategory}
                      onChange={(e) => setActiveEntry({ ...activeEntry, taxCategory: e.target.value as BookEntry['taxCategory'] })}
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-[#0B5AA7]"
                    >
                      {TAX_CATEGORY_IDS.map((id) => (
                        <option key={id} value={id}>{HOUSEHOLD_TAX_RATES[id].name}</option>
                      ))}
                    </select>
                  ) : (
                    <select
                      id="entry-group"
                      value={activeEntry.expenseCategory || (isInventoryPurchase ? 'materials' : 'other')}
                      onChange={(e) => setActiveEntry({ ...activeEntry, expenseCategory: e.target.value as ExpenseCategory })}
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-[#0B5AA7]"
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Tên đối tác */}
              <div className="space-y-1.5">
                <label htmlFor="entry-field-7" className="text-xs font-bold text-slate-700 uppercase">
                  Đối tác (Người mua / Người bán)
                </label>
                <input id="entry-field-7"
                  type="text"
                  placeholder="Tên khách hàng hoặc nhà cung cấp"
                  value={activeEntry.partnerName || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, partnerName: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              {/* Mã số thuế đối tác */}
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="entry-field-8" className="text-xs font-bold text-slate-700 uppercase">
                  Mã số thuế đối tác (nếu có)
                </label>
                <input id="entry-field-8"
                  type="text"
                  placeholder="Ví dụ: 0101928472"
                  value={activeEntry.partnerTaxCode || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, partnerTaxCode: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>
            </div>

            {/* Inventory & Combo Module Link (Only shown when relevant) */}
            {activeCandidateIndex === null && activeEntry.transactionType === 'Doanh thu' && combos.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <label htmlFor="entry-field-9" className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#0F8B8D]" />
                  Liên kết định mức xuất kho vật liệu (Combo)
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <select id="entry-field-9"
                    value={selectedComboId}
                    onChange={(e) => setSelectedComboId(e.target.value)}
                    className="flex-1 p-2 rounded-xl border border-slate-300 text-xs focus:outline-none"
                  >
                    <option value="">-- Không liên kết định mức kho --</option>
                    {combos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.materials.length} vật liệu cấu thành)
                      </option>
                    ))}
                  </select>
                  {selectedComboId && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 whitespace-nowrap">Số lượng:</span>
                      <input
                        type="number"
                        min="1"
                        value={comboQuantity}
                        onChange={(e) => setComboQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))}
                        className="w-20 p-2 rounded-xl border border-slate-300 text-xs font-bold text-center"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeCandidateIndex === null && activeEntry.transactionType === 'Chi phí' && inventoryItems.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="isInventoryPurchase"
                    checked={isInventoryPurchase}
                    onChange={(e) => setIsInventoryPurchase(e.target.checked)}
                    className="rounded text-[#0B5AA7] cursor-pointer"
                  />
                  <label htmlFor="isInventoryPurchase" className="text-xs font-bold text-slate-700 cursor-pointer">
                    Đây là chi phí mua nguyên vật liệu nhập kho
                  </label>
                </div>
                {isInventoryPurchase && (
                  <div className="flex flex-col sm:flex-row gap-3 pl-6">
                    <select
                      value={selectedInventoryItemId}
                      onChange={(e) => setSelectedInventoryItemId(e.target.value)}
                      className="flex-1 p-2 rounded-xl border border-slate-300 text-xs focus:outline-none"
                    >
                      <option value="">-- Chọn vật liệu nhập kho --</option>
                      {inventoryItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.unit})
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 whitespace-nowrap">Số lượng nhập:</span>
                      <input
                        type="number"
                        min="1"
                        value={inventoryItemQuantity}
                        onChange={(e) => setInventoryItemQuantity(Math.max(1, parseFloat(e.target.value) || 1))}
                        className="w-20 p-2 rounded-xl border border-slate-300 text-xs font-bold text-center"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-100">
              <button
                onClick={() => {
                  if (activeCandidateIndex !== null) setActiveCandidateIndex(null);
                  else if (activeEntry.id) onNavigate('ledger');
                  else setStep(1);
                }}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {activeCandidateIndex !== null || activeEntry.id ? 'Hủy sửa' : 'Quay lại'}
              </button>
              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                {activeCandidateIndex !== null ? (
                  <button
                    onClick={handleUpdateCandidate}
                    className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0B5AA7] hover:bg-[#083B66] cursor-pointer"
                  >
                    Cập nhật dòng này
                  </button>
                ) : <>
                <button
                  onClick={() => handleSaveActiveEntry('draft')}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Lưu bản nháp
                </button>
                <button
                  onClick={() => handleSaveActiveEntry('confirmed')}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0B5AA7] hover:bg-[#083B66] shadow-md transition-all flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle className="w-4 h-4" />
                  Xác nhận & Ghi sổ
                </button>
                </>}
              </div>
            </div>
          </div>}
        </div>
      )}

      {/* STEP 3: SUCCESS & NEXT ACTIONS */}
      {step === 3 && (
        <div className="text-center space-y-6 animate-fadeIn py-8">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-xs">
            <CheckCircle className="w-9 h-9" />
          </div>
          <div className="space-y-2">
            <h3 className="text-2xl font-bold text-slate-900">Đã lưu vào sổ</h3>
            <p className="text-slate-600 text-sm max-w-md mx-auto leading-relaxed">
              {resultSummary}
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-4 pt-4">
            <button
              onClick={() => {
                setFilePreview(null);
                setCandidates([]);
                setActiveEntry({
                  transactionDate: '',
                  documentNumber: '',
                  description: '',
                  transactionType: '',
                  paymentMethod: 'Chuyển khoản',
                  amount: 0,
                  partnerName: '',
                  partnerTaxCode: '',
                  status: 'draft',
                });
                setStep(1);
              }}
              className="px-6 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Xử lý chứng từ tiếp theo
            </button>
            <button
              onClick={() => onNavigate('ledger')}
              className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0B5AA7] hover:bg-[#083B66] shadow-md transition-all cursor-pointer flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4" />
              Xem Sổ Kế Toán & Xuất Excel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
