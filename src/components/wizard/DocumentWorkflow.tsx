import React, { useState, useRef } from 'react';
import { 
  BusinessProfile, 
  BookEntry, 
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
import { parseVNDAmount, validateConfirmedEntry } from '../../utils/validation';
import { getRefreshedIdToken, isFirebaseConfigured, loginWithGoogle, getFirebaseErrorMessage } from '../../lib/firebase';
import { dataService } from '../../services/dataService';

interface DocumentWorkflowProps {
  currentProfile: BusinessProfile;
  onUpdateProfile: (p: BusinessProfile) => void;
  onEntryAdded: (entry: BookEntry) => void;
  onNavigate: (tab: NavigationTab) => void;
  onShowToast: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
  combos?: ComboRecipe[];
  inventoryItems?: InventoryItem[];
}

export const DocumentWorkflow: React.FC<DocumentWorkflowProps> = ({
  currentProfile,
  onEntryAdded,
  onNavigate,
  onShowToast,
  combos = [],
  inventoryItems = [],
}) => {
  const [step, setStep] = useState<number>(1);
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
  const [selectedCandidateIndices, setSelectedCandidateIndices] = useState<number[]>([]);

  // Currently reviewed single entry (or active row from table)
  const [activeEntry, setActiveEntry] = useState<Partial<BookEntry>>({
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
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  // Inventory & combo integration
  const [selectedComboId, setSelectedComboId] = useState<string>('');
  const [comboQuantity, setComboQuantity] = useState<number>(1);
  const [isInventoryPurchase, setIsInventoryPurchase] = useState<boolean>(false);
  const [selectedInventoryItemId, setSelectedInventoryItemId] = useState<string>('');
  const [inventoryItemQuantity, setInventoryItemQuantity] = useState<number>(1);

  const fileInputRef = useRef<HTMLInputElement>(null);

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
          handleExtractionSuccess(parsed);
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
      if (!token) {
        setIsProcessing(false);
        setNeedsReauth(true);
        setErrorMsg('Để trích xuất chứng từ thực tế qua AI máy chủ, vui lòng đăng nhập tài khoản Google. Bạn cũng có thể chọn "Dùng chứng từ mẫu" bên dưới để trải nghiệm ngay.');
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
          mimeType: file.type || 'application/octet-stream',
          base64Data,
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
        setErrorMsg(`Đã đạt giới hạn yêu cầu (5 lần/5 phút). Vui lòng thử lại sau ${retryAfter} giây hoặc dùng chức năng chứng từ mẫu.`);
        setIsProcessing(false);
        return;
      }

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Máy chủ xử lý chứng từ gặp lỗi.');
      }

      handleExtractionSuccess(result.data);
    } catch (err: any) {
      console.error('Extract error:', err);
      setErrorMsg(err.message || 'Lỗi khi gửi chứng từ lên máy chủ. Bạn có thể sử dụng tính năng "Dùng chứng từ mẫu" để tiếp tục trải nghiệm.');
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

  const handleExtractionSuccess = (data: any) => {
    const isStatement = data.documentKind === 'bank_statement' || data.documentKind === 'transaction_list';
    setDocumentKind(isStatement ? 'bank_statement' : 'single_document');
    setStatementMeta(data.statementMetadata || null);

    if (isStatement && data.candidates && data.candidates.length > 0) {
      setCandidates(data.candidates);
      setSelectedCandidateIndices(data.candidates.map((_: any, idx: number) => idx)); // select all by default
      // Load first candidate into active form for inspection
      const first = data.candidates[0];
      populateFormFromCandidate(first);
    } else {
      // Single document
      setActiveEntry({
        transactionDate: data.transactionDate || '',
        documentNumber: data.documentNumber || '',
        description: data.description || '',
        transactionType: data.transactionType || '',
        paymentMethod: data.paymentMethod || 'Chuyển khoản',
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
    onShowToast('success', 'Trích xuất thành công', 'Dữ liệu đã được AI nhận diện. Vui lòng kiểm tra và hiệu chỉnh.');
    checkDuplicate(data.transactionDate, data.documentNumber, data.amount, data.description);
  };

  const populateFormFromCandidate = (cand: ExtractedCandidate) => {
    setActiveEntry({
      transactionDate: cand.transactionDate || '',
      documentNumber: cand.documentNumber || '',
      description: cand.description || '',
      transactionType: cand.transactionType || '',
      paymentMethod: cand.paymentMethod || 'Chuyển khoản',
      amount: cand.amount || 0,
      partnerName: cand.partnerName || '',
      partnerTaxCode: cand.partnerTaxCode || '',
      status: 'draft',
    });
    setFieldConfidences(cand.fieldConfidence || {});
    setWarnings(cand.warnings || []);
    setMissingFields(cand.missingFields || []);
    checkDuplicate(cand.transactionDate, cand.documentNumber, cand.amount, cand.description);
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

  // Sample Documents (Works completely independent from Gemini)
  const handleLoadSample = (sampleType: 'invoice' | 'voucher' | 'bank_statement') => {
    setIsProcessing(true);
    setErrorMsg(null);

    setTimeout(() => {
      if (sampleType === 'invoice') {
        handleExtractionSuccess({
          documentKind: 'single_document',
          transactionDate: '2026-08-25',
          documentNumber: 'HĐ-GTGT-004821',
          description: 'Bán 50 hộp Trà Sen Tây Hồ cho Khách sạn Thăng Long',
          transactionType: 'Doanh thu',
          paymentMethod: 'Chuyển khoản',
          amount: 8500000,
          partnerName: 'Công ty Cổ phần Khách Sạn Thăng Long',
          partnerTaxCode: '0101928472',
          fieldConfidence: {
            transactionDate: 96,
            documentNumber: 98,
            description: 94,
            transactionType: 92,
            paymentMethod: 95,
            amount: 99,
            partnerName: 95,
            partnerTaxCode: 97,
          },
          warnings: [],
          missingFields: [],
        });
      } else if (sampleType === 'voucher') {
        handleExtractionSuccess({
          documentKind: 'single_document',
          transactionDate: '2026-08-26',
          documentNumber: 'PC-2026-089',
          description: 'Chi tiền mua 100 chiếc bao bì hộp giấy ép kim',
          transactionType: 'Chi phí',
          paymentMethod: 'Tiền mặt',
          amount: 1650000,
          partnerName: 'Xưởng In Bao Bì Tân Phát',
          partnerTaxCode: '0106294821',
          fieldConfidence: {
            transactionDate: 92,
            documentNumber: 90,
            description: 88,
            transactionType: 85,
            paymentMethod: 95,
            amount: 98,
            partnerName: 78,
            partnerTaxCode: 80,
          },
          warnings: ['Tên đối tác viết tắt, vui lòng đối chiếu hóa đơn gốc.'],
          missingFields: [],
        });
      } else {
        // Multi-row Bank Statement
        handleExtractionSuccess({
          documentKind: 'bank_statement',
          statementMetadata: {
            bankName: 'Ngân hàng TMCP Ngoại Thương Việt Nam (Vietcombank)',
            accountNumber: '0011004829102',
            statementPeriod: '01/08/2026 - 31/08/2026',
          },
          candidates: [
            {
              sourceSheetName: 'SaoKeT8',
              rowNumber: 12,
              documentNumber: 'VCB-FT260812981',
              transactionDate: '2026-08-10',
              description: 'CTY PHUC AN NHAN TIEN THANH TOAN TIEN HANG DON 1029',
              direction: 'credit',
              transactionType: 'Doanh thu',
              paymentMethod: 'Chuyển khoản',
              amount: 4500000,
              partnerName: 'Công ty Thực phẩm Sạch',
              partnerTaxCode: '0108928124',
              overallConfidence: 94,
              fieldConfidence: { transactionDate: 98, amount: 99, transactionType: 92 },
              warnings: [],
              missingFields: [],
            },
            {
              sourceSheetName: 'SaoKeT8',
              rowNumber: 13,
              documentNumber: 'VCB-FT260814902',
              transactionDate: '2026-08-14',
              description: 'THANH TOAN TIEN DIEN THANG 7 CHO EVN HANOI',
              direction: 'debit',
              transactionType: 'Chi phí',
              paymentMethod: 'Chuyển khoản',
              amount: 1120000,
              partnerName: 'EVN Hà Nội',
              partnerTaxCode: '0100100417',
              overallConfidence: 92,
              fieldConfidence: { transactionDate: 98, amount: 99, transactionType: 95 },
              warnings: [],
              missingFields: [],
            },
            {
              sourceSheetName: 'SaoKeT8',
              rowNumber: 14,
              documentNumber: 'VCB-FT260818221',
              transactionDate: '2026-08-18',
              description: 'NGUYEN THI MAI CHUYEN KHOAN TIEN MUA 05 HOP TRA',
              direction: 'credit',
              transactionType: 'Doanh thu',
              paymentMethod: 'Chuyển khoản',
              amount: 950000,
              partnerName: 'Nguyễn Thị Mai',
              partnerTaxCode: '',
              overallConfidence: 86,
              fieldConfidence: { transactionDate: 95, amount: 99, partnerTaxCode: 50 },
              warnings: ['Khách hàng cá nhân không có MST'],
              missingFields: [],
            },
            {
              sourceSheetName: 'SaoKeT8',
              rowNumber: 15,
              documentNumber: 'VCB-FT260822109',
              transactionDate: '2026-08-22',
              description: 'TRU PHI DUY TRI DICH VU NGAN HANG VCB DIGIBIZ',
              direction: 'debit',
              transactionType: 'Chi phí',
              paymentMethod: 'Chuyển khoản',
              amount: 55000,
              partnerName: 'Vietcombank',
              partnerTaxCode: '0100112437',
              overallConfidence: 96,
              fieldConfidence: { transactionDate: 98, amount: 99, transactionType: 98 },
              warnings: [],
              missingFields: [],
            },
          ],
        });
      }
      setIsProcessing(false);
    }, 400);
  };

  // Confirm Single Entry & Post to Book
  const handleSaveActiveEntry = async (status: 'confirmed' | 'draft') => {
    try {
      const entryToSave: BookEntry = {
        id: activeEntry.id || `ent_${Date.now()}`,
        transactionDate: activeEntry.transactionDate || '',
        documentNumber: activeEntry.documentNumber || `CT-${Date.now().toString().slice(-4)}`,
        description: activeEntry.description || '',
        transactionType: (activeEntry.transactionType as any) || '',
        paymentMethod: (activeEntry.paymentMethod as any) || 'Chuyển khoản',
        amount: Math.max(0, Math.round(Number(activeEntry.amount) || 0)),
        partnerName: activeEntry.partnerName || '',
        partnerTaxCode: activeEntry.partnerTaxCode || '',
        status,
        source: 'upload',
      };

      // Combo link
      if (selectedComboId && entryToSave.transactionType === 'Doanh thu') {
        const combo = combos.find((c) => c.id === selectedComboId);
        if (combo) {
          entryToSave.linkedComboId = combo.id;
          entryToSave.linkedComboName = combo.name;
          entryToSave.linkedComboQuantity = comboQuantity;

          // Record outgoing moves for each ingredient
          for (const mat of combo.materials) {
            const outQty = mat.quantityPerCombo * comboQuantity;
            await dataService.addInventoryMove({
              id: `move_out_${Date.now()}_${mat.materialId}`,
              date: entryToSave.transactionDate,
              type: 'out',
              materialId: mat.materialId,
              materialName: mat.name,
              unit: mat.unit,
              quantity: outQty,
              relatedDocumentId: entryToSave.documentNumber,
              comboId: combo.id,
              comboName: combo.name,
              note: `Xuất kho tự động theo hóa đơn ${entryToSave.documentNumber}`,
            });
          }
        }
      }

      // Inventory Purchase link
      if (isInventoryPurchase && selectedInventoryItemId && entryToSave.transactionType === 'Chi phí') {
        const item = inventoryItems.find((i) => i.id === selectedInventoryItemId);
        if (item) {
          entryToSave.isInventoryPurchase = true;
          entryToSave.inventoryItemId = item.id;
          entryToSave.inventoryItemName = item.name;
          entryToSave.inventoryQuantity = inventoryItemQuantity;

          // Record incoming move
          await dataService.addInventoryMove({
            id: `move_in_${Date.now()}_${item.id}`,
            date: entryToSave.transactionDate,
            type: 'in',
            materialId: item.id,
            materialName: item.name,
            unit: item.unit,
            quantity: inventoryItemQuantity,
            relatedDocumentId: entryToSave.documentNumber,
            note: `Nhập kho tự động theo chứng từ mua ${entryToSave.documentNumber}`,
          });
        }
      }

      const saved = await dataService.saveBookEntry(entryToSave);
      onEntryAdded(saved);

      if (status === 'confirmed') {
        setStep(3);
        onShowToast('success', 'Đã ghi sổ thành công', `Giao dịch ${saved.documentNumber} đã được ghi vào Sổ Mẫu S2a-HKD.`);
      } else {
        onShowToast('info', 'Đã lưu bản nháp', `Giao dịch ${saved.documentNumber} đã được lưu nháp để tiếp tục hoàn thiện.`);
        setStep(1);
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

    let successCount = 0;
    let draftCount = 0;

    for (const idx of selectedCandidateIndices) {
      const cand = candidates[idx];
      if (!cand) continue;

      const isComplete = Boolean(
        cand.transactionDate &&
        cand.documentNumber &&
        cand.description &&
        (cand.transactionType === 'Doanh thu' || cand.transactionType === 'Chi phí') &&
        (cand.paymentMethod === 'Chuyển khoản' || cand.paymentMethod === 'Tiền mặt') &&
        cand.amount > 0
      );

      const status = isComplete ? 'confirmed' : 'draft';

      const entry: BookEntry = {
        id: `ent_batch_${Date.now()}_${idx}`,
        transactionDate: cand.transactionDate,
        documentNumber: cand.documentNumber,
        description: cand.description,
        transactionType: cand.transactionType,
        paymentMethod: cand.paymentMethod || 'Chuyển khoản',
        amount: cand.amount,
        partnerName: cand.partnerName,
        partnerTaxCode: cand.partnerTaxCode,
        status,
        source: 'upload',
      };

      try {
        const saved = await dataService.saveBookEntry(entry);
        onEntryAdded(saved);
        if (status === 'confirmed') successCount++;
        else draftCount++;
      } catch (e) {
        console.warn('Batch post skip/error:', e);
      }
    }

    setStep(3);
    onShowToast(
      'success',
      'Xử lý hàng loạt thành công',
      `Đã ghi sổ ${successCount} giao dịch chính thức và lưu ${draftCount} bản nháp.`
    );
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
              {needsReauth && (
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
                if (e.target.files && e.target.files[0]) {
                  handleFile(e.target.files[0]);
                }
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

          {/* Sample Document Section (Always functional) */}
          <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0F8B8D]" />
                <h4 className="text-sm font-bold text-slate-800">Dùng chứng từ mẫu để trải nghiệm ngay</h4>
              </div>
              <span className="text-[11px] text-slate-500">Không cần tải tệp & không tốn quota</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                onClick={() => handleLoadSample('invoice')}
                disabled={isProcessing}
                className="p-3 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between group"
              >
                <div>
                  <span className="inline-block px-2 py-0.5 bg-blue-100 text-blue-800 text-[10px] font-bold rounded mb-1.5">
                    Hóa đơn bán ra
                  </span>
                  <p className="text-xs font-bold text-slate-900 line-clamp-1">HĐ Bán 50 Hộp Trà Sen</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">8.500.000 đ • Khách sạn Thăng Long</p>
                </div>
                <span className="text-[11px] font-semibold text-[#0B5AA7] mt-3 group-hover:underline flex items-center gap-1">
                  Thử ngay <ArrowRight className="w-3 h-3" />
                </span>
              </button>

              <button
                onClick={() => handleLoadSample('voucher')}
                disabled={isProcessing}
                className="p-3 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between group"
              >
                <div>
                  <span className="inline-block px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded mb-1.5">
                    Phiếu chi mua hàng
                  </span>
                  <p className="text-xs font-bold text-slate-900 line-clamp-1">Chi mua bao bì hộp trà</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">1.650.000 đ • Xưởng Tân Phát</p>
                </div>
                <span className="text-[11px] font-semibold text-amber-700 mt-3 group-hover:underline flex items-center gap-1">
                  Thử ngay <ArrowRight className="w-3 h-3" />
                </span>
              </button>

              <button
                onClick={() => handleLoadSample('bank_statement')}
                disabled={isProcessing}
                className="p-3 bg-white hover:bg-teal-50 border border-slate-200 hover:border-teal-300 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between group"
              >
                <div>
                  <span className="inline-block px-2 py-0.5 bg-teal-100 text-teal-800 text-[10px] font-bold rounded mb-1.5">
                    Bảng sao kê Vietcombank
                  </span>
                  <p className="text-xs font-bold text-slate-900 line-clamp-1">Sao kê nhiều dòng giao dịch</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Bảng kê đối soát tự động</p>
                </div>
                <span className="text-[11px] font-semibold text-[#0F8B8D] mt-3 group-hover:underline flex items-center gap-1">
                  Thử ngay <ArrowRight className="w-3 h-3" />
                </span>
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
                  AI đang trích xuất số tiền, đối tác, mã số thuế và kiểm tra tính hợp lệ theo Thông tư 88/2021/TT-BTC.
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
              <p className="font-bold">KêDễ AI đã trích xuất dữ liệu chứng từ</p>
              <p className="text-blue-800 text-xs leading-relaxed">
                Người dùng có toàn quyền kiểm tra, chỉnh sửa mọi trường thông tin. Các trường có độ tin cậy thấp hoặc cần lưu ý được viền màu cảnh báo.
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
                              onClick={() => populateFormFromCandidate(cand)}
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
                  Chọn các dòng cần ghi sổ và nhấn ghi sổ hàng loạt, hoặc chỉnh sửa từng dòng ở khung biểu mẫu bên dưới.
                </p>
                <button
                  onClick={handleBatchPostStatement}
                  className="w-full sm:w-auto px-5 py-2.5 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <CheckCircle className="w-4 h-4" />
                  Ghi sổ {selectedCandidateIndices.length} dòng đã chọn
                </button>
              </div>
            </div>
          )}

          {/* Form Editor: Used for single document or for editing active row */}
          <div className="border border-slate-200 rounded-2xl p-6 bg-white space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-[#0B5AA7]" />
                Thông tin chứng từ hạch toán (Mẫu S2a-HKD)
              </h3>
              <span className="text-xs text-slate-400">Tất cả các trường đều có thể sửa đổi</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Ngày hạch toán */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Ngày hạch toán <span className="text-red-500">*</span>
                  </label>
                  {fieldConfidences.transactionDate && (
                    <span className="text-[10px] text-slate-500">
                      Tin cậy: {fieldConfidences.transactionDate}%
                    </span>
                  )}
                </div>
                <input
                  type="date"
                  value={activeEntry.transactionDate || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, transactionDate: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              {/* Số chứng từ */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Số hiệu chứng từ <span className="text-red-500">*</span>
                  </label>
                  {fieldConfidences.documentNumber && (
                    <span className="text-[10px] text-slate-500">
                      Tin cậy: {fieldConfidences.documentNumber}%
                    </span>
                  )}
                </div>
                <input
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
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Nội dung diễn giải <span className="text-red-500">*</span>
                  </label>
                  {fieldConfidences.description && (
                    <span className="text-[10px] text-slate-500">
                      Tin cậy: {fieldConfidences.description}%
                    </span>
                  )}
                </div>
                <input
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
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Số tiền (VND) <span className="text-red-500">*</span>
                  </label>
                  {fieldConfidences.amount && (
                    <span className="text-[10px] text-slate-500">
                      Tin cậy: {fieldConfidences.amount}%
                    </span>
                  )}
                </div>
                <input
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
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Loại giao dịch <span className="text-red-500">*</span>
                  </label>
                  {(!activeEntry.transactionType || (fieldConfidences.transactionType && fieldConfidences.transactionType < 80)) && (
                    <span className="text-[10px] text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded font-semibold">
                      Cần xác nhận
                    </span>
                  )}
                </div>
                <select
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
                <label className="text-xs font-bold text-slate-700 uppercase">
                  Hình thức thanh toán <span className="text-red-500">*</span>
                </label>
                <select
                  value={activeEntry.paymentMethod || 'Chuyển khoản'}
                  onChange={(e) => setActiveEntry({ ...activeEntry, paymentMethod: e.target.value as any })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                >
                  <option value="Chuyển khoản">Chuyển khoản</option>
                  <option value="Tiền mặt">Tiền mặt</option>
                </select>
              </div>

              {/* Tên đối tác */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase">
                  Đối tác (Người mua / Người bán)
                </label>
                <input
                  type="text"
                  placeholder="Tên khách hàng hoặc nhà cung cấp"
                  value={activeEntry.partnerName || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, partnerName: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              {/* Mã số thuế đối tác */}
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-bold text-slate-700 uppercase">
                  Mã số thuế đối tác (nếu có)
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: 0101928472"
                  value={activeEntry.partnerTaxCode || ''}
                  onChange={(e) => setActiveEntry({ ...activeEntry, partnerTaxCode: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>
            </div>

            {/* Inventory & Combo Module Link (Only shown when relevant) */}
            {activeEntry.transactionType === 'Doanh thu' && combos.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#0F8B8D]" />
                  Liên kết định mức xuất kho vật liệu (Combo)
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <select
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

            {activeEntry.transactionType === 'Chi phí' && inventoryItems.length > 0 && (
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
                onClick={() => setStep(1)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Quay lại tải tệp
              </button>
              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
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
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: SUCCESS & NEXT ACTIONS */}
      {step === 3 && (
        <div className="text-center space-y-6 animate-fadeIn py-8">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-xs">
            <CheckCircle className="w-9 h-9" />
          </div>
          <div className="space-y-2">
            <h3 className="text-2xl font-bold text-slate-900">Ghi sổ thành công!</h3>
            <p className="text-slate-600 text-sm max-w-md mx-auto leading-relaxed">
              Chứng từ kế toán đã được ghi chính thức vào Sổ Chi Tiết Doanh Thu, Chi Phí (Mẫu S2a-HKD theo Thông tư 88/2021/TT-BTC).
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
