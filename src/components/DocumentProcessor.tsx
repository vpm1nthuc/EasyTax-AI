import React, { useState, useRef } from 'react';
import { 
  UploadCloud, 
  FileImage, 
  FileText, 
  CheckCircle, 
  AlertCircle, 
  Loader2, 
  ArrowRight, 
  Save, 
  Eye, 
  Check, 
  RotateCcw, 
  ShieldAlert, 
  Info,
  ExternalLink,
  Package,
  Plus,
  Trash2,
  AlertTriangle,
  FileSpreadsheet,
  Layers,
  ListChecks,
  LogIn,
  Landmark,
  Filter,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingUp,
  TrendingDown
} from 'lucide-react';
import { mockApi } from '../services/mockApi';
import { useAppContext } from '../context/AppContext';
import { auth } from '../lib/firebase';
import { ExtractedTransaction, NewInventoryMove } from '../types';
import { getCurrentStock } from '../utils/inventoryCalculations';
import { validateConfirmedBookEntry, validateDraftBookEntry } from '../utils/validation';
import { checkSupportedFileType, ExtractedCandidate } from '../utils/documentParser';

interface ExpenseInventoryItemInput {
  materialId: string;
  materialName: string;
  unit: string;
  quantity: number;
}

export default function DocumentProcessor() {
  const { addBookEntry, setActiveTab, combos, profile, inventoryItems, inventoryMoves, setShowProfileModal, signOutAndReturnToAuth } = useAppContext();
  const [step, setStep] = useState(1);
  
  // Step 2 state: Upload & file selection
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isAuthError, setIsAuthError] = useState(false);
  const [selectedFile, setSelectedFile] = useState<{
    file: File;
    name: string;
    type: string;
    size: number;
    previewUrl?: string;
    isDemo?: boolean;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Step 3 state: Review & edit
  const [extractedData, setExtractedData] = useState<ExtractedTransaction | null>(null);
  const [candidateList, setCandidateList] = useState<ExtractedCandidate[]>([]);
  const [candidateFilter, setCandidateFilter] = useState<'all' | 'credit' | 'debit' | 'unclassified'>('all');
  const [selectedCandidateIndices, setSelectedCandidateIndices] = useState<Set<number>>(new Set());
  const [selectedCandidateIndex, setSelectedCandidateIndex] = useState<number>(0);
  const [formData, setFormData] = useState<{
    transactionDate: string;
    documentNumber: string;
    description: string;
    transactionType: '' | 'Doanh thu' | 'Chi phí';
    paymentMethod: '' | 'Chuyển khoản' | 'Tiền mặt';
    amount: number;
    partnerName: string;
    partnerTaxCode: string;
  } | null>(null);
  
  // Combo selection state (for Revenue)
  const [selectedComboId, setSelectedComboId] = useState<string>('');
  const [comboQuantity, setComboQuantity] = useState<number>(1);
  const [confirmNegativeStock, setConfirmNegativeStock] = useState(false);

  // Expense Inventory Input state (for Purchase / Expense)
  const [recordExpenseInventory, setRecordExpenseInventory] = useState(false);
  const [expenseMaterials, setExpenseMaterials] = useState<ExpenseInventoryItemInput[]>([]);

  const [isSaving, setIsSaving] = useState(false);
  const [hasAcknowledgedLowConfidence, setHasAcknowledgedLowConfidence] = useState(false);

  const handleReLogin = async () => {
    await signOutAndReturnToAuth();
  };

  // Handle Real File Upload via Gemini API
  const processUploadedFile = async (file: File) => {
    if (!auth.currentUser) {
      setIsAuthError(true);
      setUploadError('Vui lòng đăng nhập để xử lý chứng từ thật.');
      return;
    }

    const typeCheck = checkSupportedFileType(file.name);
    if (!typeCheck.supported) {
      setIsAuthError(false);
      setUploadError(typeCheck.error || 'Định dạng tệp không được hỗ trợ. Vui lòng chọn tệp Ảnh (JPG, PNG), PDF, Word (.DOCX), hoặc Excel (.XLSX, .XLS, .CSV).');
      return;
    }

    const MAX_SIZE = 10 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      setIsAuthError(false);
      setUploadError('Dung lượng tệp vượt quá 10MB. Vui lòng chọn tệp nhỏ hơn.');
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    setIsAuthError(false);
    setHasAcknowledgedLowConfidence(false);
    setConfirmNegativeStock(false);
    setSelectedComboId('');
    setComboQuantity(1);
    setRecordExpenseInventory(false);
    setExpenseMaterials([]);

    try {
      let base64Data: string | undefined;
      let textContent: string | undefined;
      let previewUrl: string | undefined;

      if (file.type.startsWith('image/')) {
        previewUrl = URL.createObjectURL(file);
        base64Data = await readFileAsBase64(file);
      } else if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
        previewUrl = URL.createObjectURL(file);
        base64Data = await readFileAsBase64(file);
      } else if (file.name.endsWith('.csv') || file.type.includes('csv') || file.type.includes('plain')) {
        textContent = await file.text();
      } else {
        base64Data = await readFileAsBase64(file);
      }

      setSelectedFile({
        file,
        name: file.name,
        type: file.type || 'unknown',
        size: file.size,
        previewUrl,
        isDemo: false,
      });

      const result = await mockApi.extractRealDocument({
        fileName: file.name,
        fileMimeType: file.type || 'application/octet-stream',
        base64Data,
        textContent,
        fileSize: file.size,
      });

      setExtractedData(result);
      setFormData({
        transactionDate: result.transactionDate.value,
        documentNumber: result.documentNumber.value,
        description: result.description.value,
        transactionType: result.transactionType.value,
        paymentMethod: result.paymentMethod.value,
        amount: Number(result.amount.value) || 0,
        partnerName: result.partnerName?.value || '',
        partnerTaxCode: result.partnerTaxCode.value,
      });

      const candidates = (result.candidates && result.candidates.length > 0)
        ? result.candidates
        : [
            {
              sourceSheetName: result.sourceSheetName || 'Sheet1',
              rowNumber: result.rowNumber || 1,
              documentNumber: result.documentNumber.value,
              transactionDate: result.transactionDate.value,
              description: result.description.value,
              transactionType: result.transactionType.value,
              paymentMethod: result.paymentMethod.value,
              amount: Number(result.amount.value) || 0,
              partnerName: result.partnerName?.value || '',
              partnerTaxCode: result.partnerTaxCode.value,
              overallConfidence: result.overallConfidence,
            }
          ];
      setCandidateList(candidates);
      setSelectedCandidateIndices(new Set(candidates.map((_, i) => i)));
      setSelectedCandidateIndex(0);

      setStep(3);
    } catch (err: any) {
      console.error('File extraction failed:', err);
      const is401 = err.status === 401;
      setIsAuthError(Boolean(is401));
      setUploadError(err.message || 'Không thể trích xuất dữ liệu từ chứng từ. Bạn có thể thử lại hoặc dùng chứng từ mẫu.');
    } finally {
      setIsUploading(false);
    }
  };

  const readFileAsBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result);
      };
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      processUploadedFile(files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processUploadedFile(e.dataTransfer.files[0]);
    }
  };

  const handleDemoUpload = async () => {
    setIsUploading(true);
    setUploadError(null);
    setIsAuthError(false);
    setHasAcknowledgedLowConfidence(false);
    setConfirmNegativeStock(false);
    setSelectedComboId('');
    setComboQuantity(1);
    setRecordExpenseInventory(false);
    setExpenseMaterials([]);

    try {
      const mockDoc = {
        id: 'doc-demo',
        fileName: 'hoa_don_demo.jpg',
        fileType: 'image' as const,
        size: 1024,
        uploadedAt: new Date().toISOString(),
        status: 'processing' as const,
      };
      setSelectedFile({
        file: new File([''], 'hoa_don_ban_hang_demo.jpg', { type: 'image/jpeg' }),
        name: 'hoa_don_ban_hang_demo.jpg',
        type: 'image/jpeg',
        size: 245000,
        isDemo: true,
      });

      const data = await mockApi.extractDocument(mockDoc);
      setExtractedData(data);
      setFormData({
        transactionDate: data.transactionDate.value,
        documentNumber: data.documentNumber.value,
        description: data.description.value,
        transactionType: data.transactionType.value,
        paymentMethod: data.paymentMethod.value,
        amount: data.amount.value,
        partnerName: data.partnerName?.value || '',
        partnerTaxCode: data.partnerTaxCode.value,
      });

      const candidates = data.candidates || [
        {
          sourceSheetName: data.sourceSheetName || 'Sheet1',
          rowNumber: data.rowNumber || 1,
          documentNumber: data.documentNumber.value,
          transactionDate: data.transactionDate.value,
          description: data.description.value,
          transactionType: data.transactionType.value,
          paymentMethod: data.paymentMethod.value,
          amount: data.amount.value,
          partnerName: data.partnerName?.value || '',
          partnerTaxCode: data.partnerTaxCode.value,
          overallConfidence: data.overallConfidence,
        },
      ];
      setCandidateList(candidates);
      setSelectedCandidateIndices(new Set(candidates.map((_, i) => i)));
      setSelectedCandidateIndex(0);

      setStep(3);
    } catch (e) {
      setUploadError('Có lỗi xảy ra khi tải dữ liệu chứng từ mẫu.');
    } finally {
      setIsUploading(false);
    }
  };

  const selectCandidateForEditing = (idx: number) => {
    setSelectedCandidateIndex(idx);
    const c = candidateList[idx];
    if (c) {
      setFormData({
        transactionDate: c.transactionDate || '',
        documentNumber: c.documentNumber || '',
        description: c.description || '',
        transactionType: (c.transactionType as '' | 'Doanh thu' | 'Chi phí') || '',
        paymentMethod: (c.paymentMethod as '' | 'Chuyển khoản' | 'Tiền mặt') || '',
        amount: Number(c.amount) || 0,
        partnerName: c.partnerName || '',
        partnerTaxCode: c.partnerTaxCode || '',
      });
    }
  };

  const handleToggleCandidate = (idx: number) => {
    setSelectedCandidateIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  const handleToggleSelectAllCandidates = () => {
    if (selectedCandidateIndices.size === candidateList.length) {
      setSelectedCandidateIndices(new Set());
    } else {
      setSelectedCandidateIndices(new Set(candidateList.map((_, i) => i)));
    }
  };

  const handleBatchSaveCandidates = async (status: 'draft' | 'confirmed') => {
    if (selectedCandidateIndices.size === 0) {
      alert('Vui lòng chọn ít nhất một dòng giao dịch để ghi sổ.');
      return;
    }

    setIsSaving(true);
    try {
      let savedCount = 0;
      for (const idx of selectedCandidateIndices) {
        const c = candidateList[idx];
        if (!c) continue;

        const entryToSave = {
          transactionDate: c.transactionDate || new Date().toISOString().slice(0, 10),
          documentNumber: c.documentNumber || `CT-${Date.now().toString().slice(-6)}`,
          description: c.description || 'Giao dịch từ bảng tính',
          transactionType: (c.transactionType || 'Doanh thu') as 'Doanh thu' | 'Chi phí',
          paymentMethod: (c.paymentMethod || 'Chuyển khoản') as 'Chuyển khoản' | 'Tiền mặt',
          amount: Math.max(0, Number(c.amount) || 0),
          partnerName: c.partnerName || '',
          partnerTaxCode: c.partnerTaxCode || '',
          status,
          source: selectedFile?.isDemo ? ('sample' as const) : ('gemini' as const),
        };

        await addBookEntry(entryToSave as any);
        savedCount++;
      }

      alert(
        `Đã ${status === 'confirmed' ? 'ghi sổ' : 'lưu nháp'} thành công ${savedCount} giao dịch vào Sổ kế toán.`
      );
      setActiveTab('books');
    } catch (err: any) {
      console.error('Batch save failed:', err);
      alert('Có lỗi xảy ra khi ghi sổ danh sách giao dịch.');
    } finally {
      setIsSaving(false);
    }
  };

  // Helper for expense inventory rows
  const handleAddExpenseMaterial = () => {
    const defaultItem = inventoryItems[0];
    setExpenseMaterials((prev) => [
      ...prev,
      {
        materialId: defaultItem?.id || '',
        materialName: defaultItem?.name || '',
        unit: defaultItem?.unit || 'Cái',
        quantity: 1,
      },
    ]);
  };

  const handleExpenseMaterialChange = (
    index: number,
    field: keyof ExpenseInventoryItemInput,
    val: any
  ) => {
    setExpenseMaterials((prev) => {
      const copy = [...prev];
      if (field === 'materialId') {
        const item = inventoryItems.find((i) => i.id === val);
        copy[index] = {
          ...copy[index],
          materialId: val,
          materialName: item?.name || copy[index].materialName,
          unit: item?.unit || copy[index].unit,
        };
      } else {
        copy[index] = { ...copy[index], [field]: val };
      }
      return copy;
    });
  };

  const handleRemoveExpenseMaterial = (index: number) => {
    setExpenseMaterials((prev) => prev.filter((_, i) => i !== index));
  };

  // Check negative stock for selected combo
  const selectedCombo = combos.find((c) => c.id === selectedComboId);
  const negativeStockItems: { name: string; current: number; required: number; deficit: number; unit: string }[] = [];
  
  if (formData?.transactionType === 'Doanh thu' && selectedCombo && comboQuantity > 0) {
    selectedCombo.materials.forEach((m) => {
      const required = m.quantityPerCombo * comboQuantity;
      const current = getCurrentStock(m.materialId || m.name, inventoryItems, inventoryMoves);
      if (current - required < 0) {
        negativeStockItems.push({
          name: m.name,
          current,
          required,
          deficit: required - current,
          unit: m.unit,
        });
      }
    });
  }

  const hasNegativeStockWarning = negativeStockItems.length > 0;

  // Save book entry with inventory moves
  const handleSave = async (status: 'draft' | 'confirmed') => {
    if (!formData) return;

    const parsedAmount = Number(formData.amount);
    const entryToSave = {
      transactionDate: formData.transactionDate,
      documentNumber: formData.documentNumber,
      description: formData.description,
      transactionType: formData.transactionType as 'Doanh thu' | 'Chi phí' | '',
      paymentMethod: formData.paymentMethod as 'Chuyển khoản' | 'Tiền mặt' | '',
      amount: parsedAmount,
      partnerName: formData.partnerName || '',
      partnerTaxCode: formData.partnerTaxCode || '',
      status,
      source: selectedFile?.isDemo ? ('sample' as const) : ('gemini' as const),
    };

    if (status === 'confirmed') {
      const validation = validateConfirmedBookEntry(entryToSave as any);
      if (!validation.valid) {
        alert(validation.error || 'Dữ liệu chứng từ chưa đầy đủ hoặc không hợp lệ.');
        return;
      }
      if (hasNegativeStockWarning && !confirmNegativeStock) {
        alert('Vui lòng xác nhận đồng ý xuất kho dù thiếu tồn kho trước khi ghi sổ.');
        return;
      }
    } else {
      const draftValidation = validateDraftBookEntry(entryToSave as any);
      if (!draftValidation.valid) {
        alert(draftValidation.error || 'Dữ liệu bản nháp không hợp lệ.');
        return;
      }
    }

    setIsSaving(true);
    try {
      let correctedFieldCount = 0;
      if (extractedData) {
        if (formData.transactionDate !== extractedData.transactionDate.value) correctedFieldCount++;
        if (formData.documentNumber !== extractedData.documentNumber.value) correctedFieldCount++;
        if (formData.description !== extractedData.description.value) correctedFieldCount++;
        if (formData.transactionType !== extractedData.transactionType.value) correctedFieldCount++;
        if (formData.paymentMethod !== extractedData.paymentMethod.value) correctedFieldCount++;
        if (formData.amount !== Number(extractedData.amount.value)) correctedFieldCount++;
        if (formData.partnerName !== (extractedData.partnerName?.value || '')) correctedFieldCount++;
        if (formData.partnerTaxCode !== extractedData.partnerTaxCode.value) correctedFieldCount++;
      }

      let moves: NewInventoryMove[] | undefined = undefined;

      // 1. Revenue Combo Outgoing Moves
      if (formData.transactionType === 'Doanh thu' && selectedCombo && comboQuantity > 0) {
        moves = selectedCombo.materials.map((m) => {
          const matchedItem = inventoryItems.find((it) => it.id === m.materialId || it.name.trim().toLowerCase() === m.name.trim().toLowerCase());
          return {
            date: formData.transactionDate,
            type: 'out',
            materialId: matchedItem?.id || m.materialId || '',
            materialName: m.name,
            unit: m.unit,
            quantity: m.quantityPerCombo * comboQuantity,
            comboId: selectedCombo.id,
            comboName: selectedCombo.name,
            note: `Xuất kho theo đơn bán ${comboQuantity} ${selectedCombo.sellingUnit} ${selectedCombo.name} (Số CT: ${formData.documentNumber})`,
          };
        });
      }

      // 2. Expense Inventory Incoming Moves (Purchase flow)
      if (formData.transactionType === 'Chi phí' && recordExpenseInventory && expenseMaterials.length > 0) {
        moves = expenseMaterials
          .filter((em) => em.materialName.trim() && em.quantity > 0)
          .map((em) => {
            const matchedItem = inventoryItems.find((it) => it.id === em.materialId || it.name.trim().toLowerCase() === em.materialName.trim().toLowerCase());
            return {
              date: formData.transactionDate,
              type: 'in',
              materialId: matchedItem?.id || em.materialId || '',
              materialName: em.materialName.trim(),
              unit: em.unit.trim(),
              quantity: Number(em.quantity) || 0,
              note: `Nhập kho từ hóa đơn/phiếu chi ${formData.documentNumber}`,
            };
          });
      }

      await addBookEntry(
        entryToSave as any,
        moves,
        correctedFieldCount
      );

      setStep(4);
    } catch (e: any) {
      alert(e.message || 'Không thể lưu chứng từ vào sổ. Vui lòng kiểm tra lại.');
    } finally {
      setIsSaving(false);
    }
  };

  const getFieldConf = (fieldConfVal: number | undefined, extractedConfVal: number) => {
    let conf = fieldConfVal !== undefined ? fieldConfVal : extractedConfVal;
    if (conf === undefined) conf = 0;
    return conf > 1 ? conf : Math.round(conf * 100);
  };

  const hasLowConfidenceFields = extractedData
    ? getFieldConf(extractedData.fieldConfidence?.transactionDate, extractedData.transactionDate.confidence) < 80 ||
      getFieldConf(extractedData.fieldConfidence?.documentNumber, extractedData.documentNumber.confidence) < 80 ||
      getFieldConf(extractedData.fieldConfidence?.description, extractedData.description.confidence) < 80 ||
      getFieldConf(extractedData.fieldConfidence?.transactionType, extractedData.transactionType.confidence) < 80 ||
      getFieldConf(extractedData.fieldConfidence?.paymentMethod, extractedData.paymentMethod.confidence) < 80 ||
      getFieldConf(extractedData.fieldConfidence?.amount, extractedData.amount.confidence) < 80 ||
      getFieldConf(extractedData.fieldConfidence?.partnerName, extractedData.partnerName?.confidence ?? 0) < 80 ||
      getFieldConf(extractedData.fieldConfidence?.partnerTaxCode, extractedData.partnerTaxCode.confidence) < 80
    : false;

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in duration-500">
      {/* Stepper Header */}
      <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] p-6">
        <div className="flex items-center justify-between relative">
          <div className="absolute left-0 top-1/2 transform -translate-y-1/2 w-full h-1 bg-slate-100 z-0"></div>
          <div 
            className="absolute left-0 top-1/2 transform -translate-y-1/2 h-1 bg-[#0B5AA7] z-0 transition-all duration-500" 
            style={{ width: `${((step - 1) / 3) * 100}%` }}
          ></div>
          
          {[
            { num: 1, label: 'Hồ sơ' },
            { num: 2, label: 'Tải chứng từ' },
            { num: 3, label: 'Kiểm tra' },
            { num: 4, label: 'Hoàn tất' }
          ].map((s) => (
            <div key={s.num} className="relative z-10 flex flex-col items-center">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold border-2 transition-colors duration-300 ${
                step > s.num ? 'bg-[#0B5AA7] border-[#0B5AA7] text-white' : 
                step === s.num ? 'bg-white border-[#0B5AA7] text-[#0B5AA7]' : 'bg-white border-[#D9E2EC] text-slate-400'
              }`}>
                {step > s.num ? <Check className="w-5 h-5" /> : s.num}
              </div>
              <span className={`text-xs mt-2 font-medium ${step >= s.num ? 'text-slate-900' : 'text-slate-400'}`}>{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Step 1: Profile Confirmation */}
      {step === 1 && (
        <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden animate-in slide-in-from-right-8 duration-300">
          <div className="p-6 border-b border-[#D9E2EC] bg-[#F4F7FA]">
            <h2 className="text-xl font-bold text-slate-900">Xác nhận thông tin Hộ kinh doanh</h2>
            <p className="text-[#64748B] text-sm mt-1">Thông tin này sẽ được dùng để đối chiếu và ghi sổ kế toán theo Thông tư 152/2025/TT-BTC.</p>
          </div>
          <div className="p-6 space-y-4">
            {profile ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">Tên hộ kinh doanh</label>
                    <input type="text" readOnly value={profile.name} className="w-full bg-[#F4F7FA] border border-[#D9E2EC] rounded-xl p-3 text-slate-800 font-medium" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">Mã số thuế</label>
                    <input type="text" readOnly value={profile.taxCode} className="w-full bg-[#F4F7FA] border border-[#D9E2EC] rounded-xl p-3 text-slate-800 font-medium" />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-semibold text-slate-700 mb-1">Ngành nghề kinh doanh</label>
                    <input type="text" readOnly value={profile.industry} className="w-full bg-[#F4F7FA] border border-[#D9E2EC] rounded-xl p-3 text-slate-800" />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-semibold text-slate-700 mb-1">Tỉnh / Thành phố</label>
                    <input type="text" readOnly value={profile.province} className="w-full bg-[#F4F7FA] border border-[#D9E2EC] rounded-xl p-3 text-slate-800" />
                  </div>
                </div>
                <div className="flex justify-end pt-4">
                  <button 
                    onClick={() => setStep(2)}
                    className="bg-[#0B5AA7] hover:bg-[#083B66] text-white px-6 py-3 rounded-xl font-semibold flex items-center space-x-2 transition-colors shadow-sm"
                  >
                    <span>Tiếp tục tải chứng từ</span>
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </>
            ) : (
              <div className="text-center py-8">
                <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <AlertCircle className="w-8 h-8 text-amber-600" />
                </div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">Chưa thiết lập hồ sơ</h3>
                <p className="text-[#64748B] max-w-md mx-auto mb-6">Bạn cần thiết lập thông tin Hộ kinh doanh trước khi bắt đầu xử lý chứng từ.</p>
                <button
                  onClick={() => setShowProfileModal(true)}
                  className="bg-[#0B5AA7] hover:bg-[#083B66] text-white px-6 py-3 rounded-xl font-semibold inline-flex items-center space-x-2 transition-colors shadow-sm"
                >
                  Thiết lập ngay
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Step 2: Upload Document */}
      {step === 2 && (
        <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden animate-in slide-in-from-right-8 duration-300">
          <div className="p-6 border-b border-[#D9E2EC] bg-[#F4F7FA]">
            <h2 className="text-xl font-bold text-slate-900">Tải chứng từ kế toán</h2>
            <p className="text-[#64748B] text-sm mt-1">
              Hỗ trợ tệp Ảnh (JPG, PNG), PDF, Word (.DOCX), hoặc Bảng tính (.XLSX, .XLS, .CSV). AI & hệ thống trích xuất số liệu tự động.
            </p>
          </div>
          <div className="p-8">
            {isUploading ? (
              <div className="flex flex-col items-center justify-center py-16">
                <Loader2 className="w-12 h-12 text-[#0B5AA7] animate-spin mb-4" />
                <p className="text-lg font-bold text-slate-800">Hệ thống đang phân tích và trích xuất dữ liệu...</p>
                <p className="text-[#64748B] text-sm mt-2 text-center max-w-md">
                  Đang nhận diện ngày giao dịch, số hóa đơn, số tiền và mã số thuế đối tác theo chuẩn Thông tư 152/2025/TT-BTC.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileInputChange} 
                  accept="image/jpeg,image/png,image/webp,application/pdf,text/csv,text/plain,.docx,.xlsx,.xls,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" 
                  className="hidden" 
                />
                
                <div 
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-10 text-center transition-all cursor-pointer group ${
                    isDragging 
                      ? 'border-[#0B5AA7] bg-blue-50' 
                      : 'border-blue-200 bg-blue-50/40 hover:bg-blue-50/80'
                  }`}
                >
                  <div className="bg-white p-4 rounded-full inline-block mb-4 shadow-sm group-hover:shadow-md transition-shadow">
                    <UploadCloud className="w-10 h-10 text-[#0B5AA7]" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">Kéo thả chứng từ vào đây</h3>
                  <p className="text-[#64748B] text-sm mt-1 mb-5">
                    Hỗ trợ tệp JPG, PNG, PDF, DOCX, XLSX, XLS, CSV (Dung lượng tối đa: 10MB)
                  </p>
                  <button 
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="bg-white border border-[#D9E2EC] hover:bg-slate-50 text-slate-800 px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors shadow-sm inline-flex items-center gap-2"
                  >
                    <FileImage className="w-4 h-4 text-[#0B5AA7]" />
                    <span>Chọn tệp từ máy tính</span>
                  </button>
                </div>
                
                {uploadError && (
                  <div className="bg-rose-50 border border-rose-200 text-[#C0392B] p-4 rounded-xl space-y-3">
                    <div className="flex items-start space-x-3">
                      <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="font-bold">Không thể xử lý chứng từ</p>
                        <p className="text-sm mt-1">{uploadError}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      {isAuthError && (
                        <button
                          id="btn-relogin"
                          type="button"
                          onClick={handleReLogin}
                          className="text-xs font-bold bg-[#0B5AA7] text-white px-3.5 py-1.5 rounded-lg hover:bg-[#083B66] transition-colors flex items-center gap-1.5 shadow-sm"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>Đăng nhập lại</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs font-bold bg-[#C0392B] text-white px-3 py-1.5 rounded-lg hover:bg-rose-800 transition-colors flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Thử lại với tệp khác</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDemoUpload}
                        className="text-xs font-semibold bg-white border border-rose-200 text-[#C0392B] px-3 py-1.5 rounded-lg hover:bg-rose-50 transition-colors"
                      >
                        Sử dụng chứng từ mẫu
                      </button>
                    </div>
                  </div>
                )}

                <div className="relative py-2">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-[#D9E2EC]"></div>
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-4 bg-white text-[#64748B] font-medium">Hoặc trải nghiệm nhanh với dữ liệu mẫu</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row justify-center items-center gap-3">
                  <button 
                    onClick={handleDemoUpload}
                    className="bg-[#0F8B8D] hover:bg-[#0c6e70] text-white px-6 py-3.5 rounded-xl font-bold shadow-sm hover:shadow transition-all flex items-center space-x-2 text-base w-full sm:w-auto justify-center"
                  >
                    <FileImage className="w-5 h-5" />
                    <span>Dùng chứng từ mẫu (Hóa đơn mẫu)</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Step 3: Review & Edit */}
      {step === 3 && extractedData && formData && (
        <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden animate-in slide-in-from-right-8 duration-300">
          <div className="p-6 border-b border-[#D9E2EC] bg-[#F4F7FA] flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900">Kiểm tra thông tin trích xuất</h2>
                {selectedFile?.isDemo ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                    Dữ liệu mẫu
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">
                    Trích xuất Gemini AI
                  </span>
                )}
              </div>
              <p className="text-[#64748B] text-sm mt-1">
                Người dùng có trách nhiệm kiểm tra lại thông tin trước khi xác nhận ghi vào sổ kế toán.
              </p>
            </div>
            
            <div className="bg-teal-50 border border-teal-200 rounded-xl p-3.5 text-right flex flex-col justify-center items-end min-w-[140px]">
              <p className="text-[10px] text-[#0F8B8D] font-bold uppercase tracking-wider">Độ tin cậy tổng thể</p>
              <p className="text-2xl font-black text-[#0F8B8D]">
                {extractedData.overallConfidence}%
              </p>
            </div>
          </div>
          
          <div className="p-6 space-y-6">
            {(hasLowConfidenceFields || (extractedData.warnings && extractedData.warnings.length > 0) || (extractedData.missingFields && extractedData.missingFields.length > 0)) && (
              <div className="bg-amber-50 border-2 border-amber-200 rounded-xl p-4 text-amber-900 space-y-2">
                <div className="flex items-center gap-2 font-bold text-amber-900 text-sm">
                  <ShieldAlert className="w-5 h-5 text-amber-600 flex-shrink-0" />
                  <span>Lưu ý đối chiếu: Có trường thông tin cần người dùng kiểm tra lại</span>
                </div>
                <div className="text-xs text-amber-800 space-y-1 pl-7">
                  {extractedData.warnings?.map((w, idx) => (
                    <p key={`warn-${idx}`}>• Cảnh báo: {w}</p>
                  ))}
                  {extractedData.missingFields && extractedData.missingFields.length > 0 && (
                    <p>• Trường thông tin không tìm thấy: <span className="font-semibold">{extractedData.missingFields.join(', ')}</span></p>
                  )}
                  {hasLowConfidenceFields && (
                    <p>• Các ô viền cam có độ tin cậy dưới 80%, vui lòng kiểm tra và chỉnh sửa nếu cần.</p>
                  )}
                </div>
              </div>
            )}

            {/* Bảng chọn dòng giao dịch khi tệp bảng tính có nhiều dòng */}
            {candidateList.length > 1 && (
              <div className="bg-white border-2 border-[#0B5AA7]/30 rounded-2xl p-5 shadow-xs space-y-4 animate-in fade-in duration-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#D9E2EC] pb-4">
                  <div className="flex items-center space-x-3">
                    <div className="p-2 rounded-xl bg-blue-100 text-[#0B5AA7]">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base">
                        Tìm thấy {candidateList.length} dòng giao dịch từ tệp
                      </h3>
                      <p className="text-xs text-[#64748B]">
                        Chọn dòng cần chỉnh sửa chi tiết bên dưới, hoặc tích chọn nhiều dòng để ghi sổ hàng loạt.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleSelectAllCandidates}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9E2EC] hover:bg-slate-100 text-slate-700 transition-colors"
                    >
                      {selectedCandidateIndices.size === candidateList.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                    </button>
                    <button
                      type="button"
                      disabled={isSaving || selectedCandidateIndices.size === 0}
                      onClick={() => handleBatchSaveCandidates('draft')}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#0B5AA7] text-[#0B5AA7] hover:bg-blue-50 transition-colors disabled:opacity-50"
                    >
                      <span>Lưu nháp ({selectedCandidateIndices.size})</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSaving || selectedCandidateIndices.size === 0}
                      onClick={() => handleBatchSaveCandidates('confirmed')}
                      className="px-4 py-1.5 text-xs font-bold rounded-lg bg-[#0B5AA7] hover:bg-[#083B66] text-white transition-colors flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Ghi sổ ({selectedCandidateIndices.size}) dòng</span>
                    </button>
                  </div>
                </div>

                {/* Candidate Rows Table */}
                <div className="overflow-x-auto rounded-xl border border-[#D9E2EC] max-h-60 overflow-y-auto">
                  <table className="w-full text-xs text-left text-slate-700">
                    <thead className="bg-[#F4F7FA] text-slate-700 font-bold border-b border-[#D9E2EC] sticky top-0">
                      <tr>
                        <th className="p-2.5 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={selectedCandidateIndices.size === candidateList.length}
                            onChange={handleToggleSelectAllCandidates}
                            className="rounded text-[#0B5AA7]"
                          />
                        </th>
                        <th className="p-2.5">Trang & Dòng</th>
                        <th className="p-2.5">Ngày</th>
                        <th className="p-2.5">Số chứng từ</th>
                        <th className="p-2.5">Diễn giải</th>
                        <th className="p-2.5">Loại</th>
                        <th className="p-2.5 text-right">Số tiền</th>
                        <th className="p-2.5 text-center">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D9E2EC] bg-white">
                      {candidateList.map((c, idx) => {
                        const isSelected = selectedCandidateIndices.has(idx);
                        const isCurrentActive = selectedCandidateIndex === idx;
                        return (
                          <tr 
                            key={`cand-${idx}`}
                            className={`hover:bg-blue-50/50 transition-colors ${isCurrentActive ? 'bg-blue-50/80 font-medium' : ''}`}
                          >
                            <td className="p-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleCandidate(idx)}
                                className="rounded text-[#0B5AA7]"
                              />
                            </td>
                            <td className="p-2.5 text-slate-600 font-mono">
                              {c.sourceSheetName || 'Sheet1'} (R{c.rowNumber || idx + 1})
                            </td>
                            <td className="p-2.5 whitespace-nowrap">{c.transactionDate || '-'}</td>
                            <td className="p-2.5 font-mono font-semibold text-slate-800">{c.documentNumber || '-'}</td>
                            <td className="p-2.5 max-w-[200px] truncate" title={c.description}>{c.description || '-'}</td>
                            <td className="p-2.5">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                c.transactionType === 'Doanh thu' ? 'bg-teal-100 text-[#0F8B8D]' : 'bg-amber-100 text-amber-800'
                              }`}>
                                {c.transactionType || 'Doanh thu'}
                              </span>
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                              {Number(c.amount || 0).toLocaleString('vi-VN')} đ
                            </td>
                            <td className="p-2.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => selectCandidateForEditing(idx)}
                                className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                                  isCurrentActive
                                    ? 'bg-[#0B5AA7] text-white'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                }`}
                              >
                                {isCurrentActive ? 'Đang sửa' : 'Xem & Sửa'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Document Preview Box */}
              <div className="bg-[#F4F7FA] rounded-xl p-4 border border-[#D9E2EC] flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-[#0B5AA7]" />
                      Bản xem trước chứng từ
                    </span>
                    <span className="text-xs text-[#64748B] truncate max-w-[200px]">
                      {selectedFile?.name || 'Chung_tu.pdf'}
                    </span>
                  </div>

                  {selectedFile?.previewUrl && selectedFile.type.startsWith('image/') ? (
                    <div className="bg-white rounded-lg p-2 border border-[#D9E2EC] overflow-hidden max-h-[420px] flex items-center justify-center">
                      <img 
                        src={selectedFile.previewUrl} 
                        alt="Bản xem trước chứng từ" 
                        referrerPolicy="no-referrer"
                        className="max-h-[380px] w-auto object-contain rounded"
                      />
                    </div>
                  ) : selectedFile?.previewUrl && (selectedFile.type.includes('pdf') || selectedFile.name.endsWith('.pdf')) ? (
                    <div className="bg-white rounded-lg p-6 border border-[#D9E2EC] text-center space-y-3 min-h-[300px] flex flex-col items-center justify-center">
                      <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto">
                        <FileText className="w-8 h-8" />
                      </div>
                      <p className="font-bold text-slate-800">{selectedFile.name}</p>
                      <p className="text-xs text-[#64748B]">Tệp PDF đã được Gemini AI phân tích cấu trúc</p>
                      <a 
                        href={selectedFile.previewUrl} 
                        target="_blank" 
                        rel="noreferrer" 
                        className="inline-flex items-center text-xs font-semibold text-[#0B5AA7] hover:underline"
                      >
                        Mở xem tệp PDF đầy đủ <ExternalLink className="w-3.5 h-3.5 ml-1" />
                      </a>
                    </div>
                  ) : (
                    <div className="bg-white rounded-lg p-6 border border-[#D9E2EC] shadow-sm space-y-4 text-xs text-slate-700">
                      <div className="border-b border-[#D9E2EC] pb-3 flex justify-between items-start">
                        <div>
                          <p className="font-black text-sm text-slate-900">HÓA ĐƠN BÁN HÀNG</p>
                          <p className="text-[11px] text-[#64748B]">Mẫu số: 02GTTT - Ký hiệu: HD001254</p>
                        </div>
                        <span className="text-[10px] bg-green-50 text-green-700 px-2 py-0.5 rounded border border-green-200 font-bold">
                          Đã thanh toán
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <p><span className="text-[#64748B]">Đơn vị bán:</span> Hộ kinh doanh Hoa Lan</p>
                        <p><span className="text-[#64748B]">MST:</span> 8312345678</p>
                        <p><span className="text-[#64748B]">Người mua:</span> {formData.partnerName || 'Khách hàng đối tác'}</p>
                        <p><span className="text-[#64748B]">MST Đối tác:</span> {formData.partnerTaxCode || '0312345678'}</p>
                      </div>
                      <div className="bg-[#F4F7FA] p-2.5 rounded border border-[#D9E2EC]">
                        <p className="font-semibold text-slate-800">{formData.description || '20 set chè dưỡng nhan cao cấp'}</p>
                        <div className="flex justify-between items-center mt-2 pt-2 border-t border-[#D9E2EC]">
                          <span className="font-bold text-slate-900">Tổng tiền:</span>
                          <span className="font-black text-sm text-[#0F8B8D]">
                            {Number(formData.amount).toLocaleString('vi-VN')} đ
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-[#D9E2EC] flex items-center justify-between text-xs text-[#64748B]">
                  <span>Trạng thái: Đã trích xuất</span>
                  <button 
                    onClick={() => setStep(2)} 
                    className="text-[#0B5AA7] hover:underline font-semibold"
                  >
                    Chọn tệp khác
                  </button>
                </div>
              </div>

              {/* Editable Form Fields */}
              <div className="space-y-4">
                <Field
                  label="Ngày giao dịch"
                  value={formData.transactionDate}
                  onChange={(v: string) => setFormData({...formData, transactionDate: v})}
                  confidence={extractedData.transactionDate.confidence}
                  type="date"
                />
                
                <Field
                  label="Số chứng từ / Số hóa đơn"
                  value={formData.documentNumber}
                  onChange={(v: string) => setFormData({...formData, documentNumber: v})}
                  confidence={extractedData.documentNumber.confidence}
                  placeholder="Ví dụ: HD001254 hoặc PT001"
                />
                
                <Field
                  label="Nội dung diễn giải"
                  value={formData.description}
                  onChange={(v: string) => setFormData({...formData, description: v})}
                  confidence={extractedData.description.confidence}
                  placeholder="Mô tả hàng hóa, dịch vụ"
                />
                
                <div className="grid grid-cols-2 gap-4">
                  <Field
                    label="Loại giao dịch"
                    value={formData.transactionType}
                    onChange={(v: string) => {
                      setFormData({...formData, transactionType: v as any});
                      setSelectedComboId('');
                      setRecordExpenseInventory(false);
                    }}
                    confidence={extractedData.transactionType.confidence}
                    type="select"
                    options={['Doanh thu', 'Chi phí']}
                  />
                  <Field
                    label="Hình thức thanh toán"
                    value={formData.paymentMethod}
                    onChange={(v: string) => setFormData({...formData, paymentMethod: v as any})}
                    confidence={extractedData.paymentMethod.confidence}
                    type="select"
                    options={['Chuyển khoản', 'Tiền mặt']}
                  />
                </div>

                <div>
                  <Field
                    label="Số tiền (VND)"
                    value={formData.amount}
                    onChange={(v: any) => setFormData({...formData, amount: Number(v) || 0})}
                    confidence={extractedData.amount.confidence}
                    type="number"
                  />
                  <p className="text-[11px] text-[#0F8B8D] font-semibold mt-1 text-right">
                    Định dạng: {Number(formData.amount).toLocaleString('vi-VN')} đ
                  </p>
                </div>
                
                <Field
                  label="Tên đối tác (Người mua / bán)"
                  value={formData.partnerName}
                  onChange={(v: string) => setFormData({...formData, partnerName: v})}
                  confidence={extractedData.partnerName?.confidence ?? 0}
                  placeholder="Tên công ty hoặc khách hàng"
                />

                <Field
                  label="Mã số thuế đối tác (nếu có)"
                  value={formData.partnerTaxCode}
                  onChange={(v: string) => setFormData({...formData, partnerTaxCode: v})}
                  confidence={extractedData.partnerTaxCode.confidence}
                  placeholder="10 hoặc 13 chữ số"
                />

                {/* COMBO SELECTION FOR REVENUE */}
                {formData.transactionType === 'Doanh thu' && (
                  <div className="p-4 bg-teal-50 border border-teal-200 rounded-xl space-y-3">
                    <div className="flex items-center gap-2 text-teal-800 font-bold mb-2">
                      <Package className="w-5 h-5 text-[#0F8B8D]" />
                      <h4>Trừ kho vật liệu theo định mức (Tùy chọn)</h4>
                    </div>
                    {combos.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label className="text-[11px] font-bold text-teal-700 uppercase tracking-wider block mb-1">
                            Chọn Combo / Sản phẩm
                          </label>
                          <select 
                            value={selectedComboId}
                            onChange={(e) => {
                              setSelectedComboId(e.target.value);
                              setConfirmNegativeStock(false);
                            }}
                            className="w-full bg-white border border-teal-300 rounded-lg px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                          >
                            <option value="">-- Không trừ kho --</option>
                            {combos.filter(c => !c.isArchived).map(c => (
                              <option key={c.id} value={c.id}>{c.name} ({c.sellingUnit})</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-teal-700 uppercase tracking-wider block mb-1">
                            Số lượng bán
                          </label>
                          <input 
                            type="number"
                            min="1"
                            value={comboQuantity}
                            onChange={(e) => {
                              setComboQuantity(Math.max(1, parseInt(e.target.value) || 1));
                              setConfirmNegativeStock(false);
                            }}
                            disabled={!selectedComboId}
                            className="w-full bg-white border border-teal-300 rounded-lg px-3 py-2 text-sm focus:border-teal-500 focus:outline-none disabled:bg-slate-100 disabled:border-slate-200"
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-teal-700">
                        Chưa có định mức Combo nào. Bạn có thể tạo tại tab <strong>Sổ vật liệu, dụng cụ</strong>.
                      </p>
                    )}

                    {selectedComboId && selectedCombo && (
                      <div className="text-xs text-teal-800 mt-2 p-3 bg-white rounded-lg border border-teal-100 space-y-1">
                        <p className="font-semibold text-teal-900">Chi tiết vật liệu sẽ tự động xuất kho:</p>
                        <ul className="list-disc list-inside space-y-0.5">
                          {selectedCombo.materials.map((m, idx) => {
                            const cur = getCurrentStock(m.materialId || m.name, inventoryItems, inventoryMoves);
                            const req = m.quantityPerCombo * comboQuantity;
                            return (
                              <li key={idx} className={cur < req ? 'text-red-700 font-medium' : ''}>
                                {m.name}: <strong>{req} {m.unit}</strong> (Hiện tồn: {cur} {m.unit})
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {/* Negative Stock Warning Box */}
                    {hasNegativeStockWarning && (
                      <div className="p-3 bg-rose-50 border-2 border-[#C0392B] rounded-xl text-xs text-[#C0392B] space-y-2">
                        <div className="flex items-center gap-1.5 font-bold text-sm">
                          <AlertTriangle className="w-4 h-4 text-[#C0392B] shrink-0" />
                          <span>Cảnh báo: Xuất kho sẽ dẫn đến ÂM KHO!</span>
                        </div>
                        <ul className="list-disc list-inside space-y-1 pl-1">
                          {negativeStockItems.map((item, idx) => (
                            <li key={idx}>
                              <strong>{item.name}</strong>: Đang tồn {item.current} {item.unit}, cần xuất {item.required} {item.unit} (Thiếu hụt: <strong>{item.deficit} {item.unit}</strong>)
                            </li>
                          ))}
                        </ul>
                        <div className="pt-2 border-t border-rose-200 flex items-start gap-2">
                          <input 
                            type="checkbox"
                            id="confirmNegativeStock"
                            checked={confirmNegativeStock}
                            onChange={(e) => setConfirmNegativeStock(e.target.checked)}
                            className="mt-0.5 w-4 h-4 text-[#C0392B] rounded border-rose-300 focus:ring-rose-500"
                          />
                          <label htmlFor="confirmNegativeStock" className="font-bold text-rose-900 cursor-pointer">
                            Tôi đã kiểm tra và xác nhận vẫn xuất kho dù tồn kho không đủ (cho phép âm kho).
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* PURCHASE FLOW FOR EXPENSE / CHI PHÍ */}
                {formData.transactionType === 'Chi phí' && (
                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-blue-900 font-bold text-sm">
                        <Package className="w-5 h-5 text-[#0B5AA7]" />
                        <span>Ghi nhận nhập kho vật liệu (Tùy chọn)</span>
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-blue-900">
                        <input 
                          type="checkbox"
                          checked={recordExpenseInventory}
                          onChange={(e) => {
                            setRecordExpenseInventory(e.target.checked);
                            if (e.target.checked && expenseMaterials.length === 0) {
                              handleAddExpenseMaterial();
                            }
                          }}
                          className="w-4 h-4 text-[#0B5AA7] rounded border-blue-300 focus:ring-[#0B5AA7]"
                        />
                        <span>Có nhập kho vật liệu</span>
                      </label>
                    </div>

                    {recordExpenseInventory && (
                      <div className="space-y-3 pt-2">
                        <p className="text-xs text-blue-800">
                          Nhập số lượng thực tế tiếp nhận vào kho (Số lượng không tự suy đoán từ tổng tiền hóa đơn):
                        </p>
                        
                        {expenseMaterials.map((em, idx) => (
                          <div key={idx} className="flex flex-col sm:flex-row gap-2 items-start sm:items-center bg-white p-2.5 rounded-lg border border-blue-200">
                            <div className="flex-1 w-full">
                              <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Vật liệu</label>
                              {inventoryItems.length > 0 ? (
                                <select 
                                  value={em.materialId}
                                  onChange={(e) => handleExpenseMaterialChange(idx, 'materialId', e.target.value)}
                                  className="w-full border border-[#D9E2EC] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0B5AA7]"
                                >
                                  <option value="">-- Chọn vật liệu đã tạo --</option>
                                  {inventoryItems.filter(it => !it.isArchived).map(it => (
                                    <option key={it.id} value={it.id}>{it.name} ({it.unit})</option>
                                  ))}
                                </select>
                              ) : (
                                <input 
                                  type="text"
                                  value={em.materialName}
                                  onChange={(e) => handleExpenseMaterialChange(idx, 'materialName', e.target.value)}
                                  placeholder="Tên vật tư / hàng hóa"
                                  className="w-full border border-[#D9E2EC] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0B5AA7]"
                                />
                              )}
                            </div>

                            <div className="w-full sm:w-24">
                              <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Đơn vị</label>
                              <input 
                                type="text"
                                value={em.unit}
                                onChange={(e) => handleExpenseMaterialChange(idx, 'unit', e.target.value)}
                                placeholder="kg, cái..."
                                className="w-full border border-[#D9E2EC] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0B5AA7]"
                              />
                            </div>

                            <div className="w-full sm:w-28">
                              <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Số lượng nhập</label>
                              <input 
                                type="number"
                                min="0.01"
                                step="any"
                                value={em.quantity}
                                onChange={(e) => handleExpenseMaterialChange(idx, 'quantity', parseFloat(e.target.value) || 0)}
                                className="w-full border border-[#D9E2EC] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#16875B] focus:outline-none focus:border-[#0B5AA7]"
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRemoveExpenseMaterial(idx)}
                              className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg shrink-0 mt-3 sm:mt-3"
                              title="Xóa dòng"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}

                        <button
                          type="button"
                          onClick={handleAddExpenseMaterial}
                          className="text-xs font-semibold text-[#0B5AA7] hover:text-[#083B66] flex items-center gap-1 mt-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Thêm vật liệu nhập kho khác
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Legal Disclaimer Requirement */}
                <div className="p-3 bg-[#F4F7FA] border border-[#D9E2EC] rounded-xl text-xs text-[#64748B] flex items-start gap-2">
                  <Info className="w-4 h-4 text-[#0B5AA7] shrink-0 mt-0.5" />
                  <span>
                    Thông tin dùng để hỗ trợ tham khảo, cần đối chiếu nguồn chính thức trước khi thực hiện.
                  </span>
                </div>

                {/* Low Confidence Acknowledgement */}
                {hasLowConfidenceFields && (
                  <div className="p-3 bg-amber-50 border-2 border-[#D97706] rounded-xl flex items-start gap-3">
                    <input 
                      type="checkbox" 
                      id="ackLowConf"
                      checked={hasAcknowledgedLowConfidence}
                      onChange={e => setHasAcknowledgedLowConfidence(e.target.checked)}
                      className="mt-0.5 w-4 h-4 text-[#0B5AA7] border-gray-300 rounded focus:ring-[#0B5AA7]"
                    />
                    <label htmlFor="ackLowConf" className="text-sm font-semibold text-amber-900 cursor-pointer">
                      Tôi đã kiểm tra các trường có độ tin cậy thấp.
                    </label>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="pt-4 border-t border-[#D9E2EC] flex flex-col sm:flex-row gap-3">
                  <button 
                    onClick={() => setStep(2)}
                    className="px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-[#F4F7FA] rounded-xl transition-colors order-3 sm:order-1 border border-transparent"
                    disabled={isSaving}
                  >
                    Quay lại
                  </button>
                  <div className="flex-1"></div>
                  <button 
                    onClick={() => handleSave('draft')}
                    className="px-5 py-2.5 text-sm font-semibold text-slate-700 border border-[#D9E2EC] rounded-xl hover:bg-[#F4F7FA] transition-colors order-2 flex justify-center items-center"
                    disabled={isSaving}
                  >
                    Lưu bản nháp
                  </button>
                  <button 
                    onClick={() => handleSave('confirmed')}
                    className="px-7 py-2.5 text-sm font-bold text-white bg-[#0B5AA7] rounded-xl hover:bg-[#083B66] shadow-sm transition-all order-1 sm:order-3 flex justify-center items-center disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={
                      isSaving || 
                      (hasLowConfidenceFields && !hasAcknowledgedLowConfidence) ||
                      (hasNegativeStockWarning && !confirmNegativeStock)
                    }
                  >
                    {isSaving ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <>
                        <Save className="w-4 h-4 mr-2" />
                        Xác nhận và ghi sổ
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Completion */}
      {step === 4 && (
        <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden text-center p-12 animate-in slide-in-from-right-8 duration-300">
          <div className="w-20 h-20 bg-green-50 text-[#16875B] rounded-full flex items-center justify-center mx-auto mb-6 border border-green-200">
            <CheckCircle className="w-10 h-10" />
          </div>
          <h2 className="text-3xl font-bold text-slate-900 mb-3">Ghi sổ thành công!</h2>
          <p className="text-slate-600 max-w-md mx-auto mb-8 text-sm leading-relaxed">
            Chứng từ đã được người dùng kiểm tra và ghi vào <strong>Sổ doanh thu, chi phí (Mẫu S1-HKD)</strong> theo đúng quy định Thông tư 152/2025/TT-BTC.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <button 
              onClick={() => {
                setExtractedData(null);
                setFormData(null);
                setSelectedFile(null);
                setUploadError(null);
                setStep(2);
              }}
              className="px-6 py-3 rounded-xl font-semibold border border-[#D9E2EC] text-slate-700 hover:bg-[#F4F7FA] transition-colors"
            >
              Xử lý chứng từ khác
            </button>
            <button 
              onClick={() => setActiveTab('book')}
              className="px-6 py-3 rounded-xl font-bold bg-[#0B5AA7] hover:bg-[#083B66] text-white shadow-sm transition-colors flex items-center justify-center"
            >
              <Eye className="w-5 h-5 mr-2" />
              Xem Sổ kế toán
            </button>
            <button 
              onClick={() => setActiveTab('inventory')}
              className="px-6 py-3 rounded-xl font-bold bg-[#0F8B8D] hover:bg-[#0c6e70] text-white shadow-sm transition-colors flex items-center justify-center"
            >
              <Package className="w-5 h-5 mr-2" />
              Xem Sổ vật liệu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface FieldProps {
  label: string;
  value: any;
  onChange: (v: any) => void;
  confidence: number;
  type?: 'text' | 'number' | 'date' | 'select';
  options?: string[];
  placeholder?: string;
}

function Field({ label, value, onChange, confidence, type = 'text', options = [], placeholder }: FieldProps) {
  const normalizedConfidence = confidence > 1 ? confidence : Math.round(confidence * 100);
  const isLowConfidence = normalizedConfidence < 80;
  
  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center">
        <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
          {label} {isLowConfidence && <span className="text-[#D97706] font-bold lowercase">(cần kiểm tra)</span>}
        </label>
      </div>
      
      <div className="relative">
        {type === 'select' ? (
          <select 
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            className={`w-full bg-[#F4F7FA] border rounded-xl px-3.5 py-2.5 text-sm font-medium focus:outline-none transition-colors pr-16 ${
              isLowConfidence 
                ? 'bg-amber-50/70 border-2 border-[#D97706] text-amber-950 font-bold' 
                : 'border-[#D9E2EC] text-slate-800 focus:border-[#0B5AA7]'
            }`}
          >
            <option value="" disabled hidden>-- Chọn --</option>
            {options.map((opt: string) => <option key={opt} value={opt}>{opt}</option>)}
          </select>
        ) : (
          <input 
            type={type} 
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            className={`w-full bg-[#F4F7FA] border rounded-xl px-3.5 py-2.5 text-sm font-medium focus:outline-none transition-colors pr-16 ${
              isLowConfidence 
                ? 'bg-amber-50/70 border-2 border-[#D97706] text-amber-950 font-bold' 
                : 'border-[#D9E2EC] text-slate-800 focus:border-[#0B5AA7]'
            } ${type === 'number' ? 'font-bold text-[#0F8B8D]' : ''}`}
          />
        )}

        {isLowConfidence ? (
          <div className="absolute right-3 top-2.5 flex items-center gap-1 pointer-events-none">
            <AlertCircle className="w-4 h-4 text-[#D97706]" />
            <span className="text-[11px] text-[#D97706] font-extrabold">{normalizedConfidence}%</span>
          </div>
        ) : (
          <div className="absolute right-3 top-2.5 flex items-center gap-1 pointer-events-none">
            <Check className="w-3.5 h-3.5 text-[#16875B]" />
            <span className="text-[11px] text-[#16875B] font-bold">{normalizedConfidence}%</span>
          </div>
        )}
      </div>
    </div>
  );
}
