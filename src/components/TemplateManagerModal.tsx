import React, { useState, useMemo } from 'react';
import {
  X,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Clock,
  Archive,
  ExternalLink,
  Edit3,
  Upload,
  Plus,
  Table,
  FileSpreadsheet,
  Info,
  ShieldCheck,
  Check,
  Save,
  RotateCcw
} from 'lucide-react';
import { AccountingTemplateDefinition, TemplateVariableMapping, WorksheetGroupingRule } from '../types/templateLibrary';
import {
  getAllTemplates,
  saveTemplate,
  toggleTemplateActive,
  updateTemplateVariableMapping,
  resetToDefaultTemplates
} from '../utils/templateLibraryStorage';
import { parseXlsxTemplateReference, ParsedTemplateStructure } from '../utils/templateXlsxImporter';

interface TemplateManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTemplatesChanged?: () => void;
}

export default function TemplateManagerModal({
  isOpen,
  onClose,
  onTemplatesChanged,
}: TemplateManagerModalProps) {
  const [templates, setTemplates] = useState<AccountingTemplateDefinition[]>(() => getAllTemplates());
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'pending' | 'archived'>('all');
  
  // Selected template for editing placeholders
  const [editingTemplate, setEditingTemplate] = useState<AccountingTemplateDefinition | null>(null);
  const [placeholderForm, setPlaceholderForm] = useState<TemplateVariableMapping>({
    businessNamePlaceholder: '{ten_ho_kinh_doanh}',
    taxCodePlaceholder: '{ma_so_thue}',
    addressPlaceholder: '{dia_chi}',
    businessLocationPlaceholder: '{dia_diem_kd}',
    reportingPeriodPlaceholder: '{ky_ke_khai}',
    creationDatePlaceholder: '{ngay_lap_so}',
    representativePlaceholder: '{nguoi_dai_dien}',
  });

  // Upload Reference File Wizard
  const [isUploadWizardOpen, setIsUploadWizardOpen] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [parsedStructure, setParsedStructure] = useState<ParsedTemplateStructure | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2>(1);

  // Wizard New Template Form
  const [newTplCode, setNewTplCode] = useState('');
  const [newTplName, setNewTplName] = useState('');
  const [newLegalRefTitle, setNewLegalRefTitle] = useState('');
  const [newLegalRefNumber, setNewLegalRefNumber] = useState('');
  const [newEffectiveFrom, setNewEffectiveFrom] = useState('2026-01-01');
  const [newSourceTitle, setNewSourceTitle] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [newReviewStatus, setNewReviewStatus] = useState<'reviewed' | 'pending_review'>('pending_review');
  const [newGroupingRule, setNewGroupingRule] = useState<WorksheetGroupingRule>('monthly');
  const [newIsActive, setNewIsActive] = useState(false);

  // Status message
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const refreshTemplates = () => {
    const fresh = getAllTemplates();
    setTemplates(fresh);
    if (onTemplatesChanged) onTemplatesChanged();
  };

  const filteredTemplates = useMemo(() => {
    return templates.filter((tpl) => {
      if (filterTab === 'active') return tpl.isActive && tpl.reviewStatus === 'reviewed';
      if (filterTab === 'pending') return tpl.reviewStatus === 'pending_review';
      if (filterTab === 'archived') return tpl.reviewStatus === 'archived' || !tpl.isActive;
      return true;
    });
  }, [templates, filterTab]);

  if (!isOpen) return null;

  // Handle toggle active
  const handleToggleActive = (tpl: AccountingTemplateDefinition) => {
    setActionMessage(null);
    try {
      if (!tpl.isActive) {
        // Enforce required legal metadata before activation
        if (tpl.reviewStatus !== 'reviewed') {
          throw new Error('Mẫu sổ cần được rà soát và chuyển trạng thái sang "Đã rà soát" trước khi kích hoạt.');
        }
        if (!tpl.sourceTitle || !tpl.sourceUrl || !tpl.effectiveFrom) {
          throw new Error('Mẫu sổ cần có đầy đủ Nguồn chính thức, Đường dẫn tra cứu và Ngày hiệu lực.');
        }
      }
      toggleTemplateActive(tpl.templateId, !tpl.isActive);
      refreshTemplates();
      setActionMessage({
        type: 'success',
        text: `Đã ${!tpl.isActive ? 'kích hoạt' : 'tạm ngưng'} mẫu biểu "${tpl.templateCode}".`,
      });
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err?.message || 'Không thể thay đổi trạng thái kích hoạt.',
      });
    }
  };

  // Open placeholder editor
  const handleOpenPlaceholderEditor = (tpl: AccountingTemplateDefinition) => {
    setEditingTemplate(tpl);
    setPlaceholderForm(
      tpl.variableMapping || {
        businessNamePlaceholder: '{ten_ho_kinh_doanh}',
        taxCodePlaceholder: '{ma_so_thue}',
        addressPlaceholder: '{dia_chi}',
        businessLocationPlaceholder: '{dia_diem_kd}',
        reportingPeriodPlaceholder: '{ky_ke_khai}',
        creationDatePlaceholder: '{ngay_lap_so}',
        representativePlaceholder: '{nguoi_dai_dien}',
      }
    );
  };

  const handleSavePlaceholders = () => {
    if (!editingTemplate) return;
    updateTemplateVariableMapping(editingTemplate.templateId, placeholderForm);
    refreshTemplates();
    setEditingTemplate(null);
    setActionMessage({
      type: 'success',
      text: `Đã cập nhật các biến thay thế cho mẫu "${editingTemplate.templateCode}".`,
    });
  };

  // Handle reference XLSX upload
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setActionMessage({ type: 'error', text: 'Vui lòng chọn tệp định dạng .XLSX.' });
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseXlsxTemplateReference(buffer);
      setParsedStructure(parsed);
      setUploadedFileName(file.name);
      setNewTplCode(file.name.replace(/\.xlsx$/i, '').toUpperCase());
      setNewTplName('Sổ kế toán mẫu tham chiếu');
      setIsUploadWizardOpen(true);
      setWizardStep(1);
      setActionMessage(null);
    } catch (err: any) {
      console.error('Error parsing XLSX template:', err);
      setActionMessage({
        type: 'error',
        text: `Không thể phân tích tệp Excel mẫu: ${err?.message || 'Định dạng không hợp lệ'}`,
      });
    }
  };

  // Save new template from wizard
  const handleSaveNewTemplate = () => {
    if (!newTplCode.trim()) {
      setActionMessage({ type: 'error', text: 'Vui lòng nhập Mã số biểu mẫu (ví dụ: Mẫu số S1a-HKD).' });
      return;
    }
    if (!newTplName.trim()) {
      setActionMessage({ type: 'error', text: 'Vui lòng nhập Tên đầy đủ của mẫu sổ.' });
      return;
    }
    if (newIsActive && (newReviewStatus !== 'reviewed' || !newSourceTitle.trim() || !newSourceUrl.trim() || !newEffectiveFrom)) {
      setActionMessage({
        type: 'error',
        text: 'Trước khi kích hoạt, bắt buộc phải có Nguồn chính thức, Đường dẫn tra cứu, Ngày hiệu lực và trạng thái "Đã rà soát".',
      });
      return;
    }

    const templateId = `custom-${newTplCode.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`;
    const newTemplate: AccountingTemplateDefinition = {
      templateId,
      templateCode: newTplCode.trim(),
      templateName: newTplName.trim(),
      legalReferenceTitle: newLegalRefTitle.trim() || 'Biểu mẫu quy định theo pháp luật kế toán',
      legalReferenceNumber: newLegalRefNumber.trim() || 'Quy định hiện hành',
      effectiveFrom: newEffectiveFrom,
      sourceTitle: newSourceTitle.trim() || 'Nguồn quy định chính thức',
      sourceUrl: newSourceUrl.trim() || 'https://mof.gov.vn',
      reviewStatus: newReviewStatus,
      isActive: newIsActive,
      isConfigured: true,
      applicableTaxScenarios: ['Hộ kinh doanh kê khai theo quy định'],
      requiredProfileFields: ['name', 'taxCode', 'address'],
      requiredDataFields: ['transactionDate', 'description', 'amount'],
      worksheetGroupingRule: newGroupingRule,
      workbookLayoutDefinition: {
        headerRows: {
          businessNameCell: 'A1',
          taxCodeCell: 'A2',
          addressCell: 'A3',
          templateCodeCell: 'D1',
          legalRefCell: 'D2',
          bookTitleText: newTplName.toUpperCase(),
        },
        tableLayout: {
          headerRowIndex: parsedStructure?.suggestedHeaderRow || 9,
          dataStartRowIndex: parsedStructure?.suggestedDataStartRow || 11,
          columns: parsedStructure?.suggestedColumns || [
            { key: 'transactionDate', label: 'Ngày tháng', codeLabel: 'A', width: 16, align: 'center', isDate: true },
            { key: 'description', label: 'Diễn giải', codeLabel: 'B', width: 44, align: 'left' },
            { key: 'amount', label: 'Số tiền', codeLabel: '1', width: 22, align: 'right', isCurrency: true, numFmt: '#,##0' },
          ],
          hasTotalRow: true,
          totalRowLabel: 'Tổng cộng',
          totalFormulaColumnKeys: ['amount'],
        },
      },
      fontStyleDefinition: {
        fontFamily: 'Times New Roman',
        bodyFontSize: 13,
        titleFontSize: 14,
        headerFontSize: 13,
        hasThinBorder: true,
      },
      validationRules: [
        { id: 'v1', name: 'Kiểm tra tổng cộng', description: 'Tổng tiền chi tiết bằng số tổng cộng', severity: 'error' },
      ],
    };

    saveTemplate(newTemplate);
    refreshTemplates();
    setIsUploadWizardOpen(false);
    setParsedStructure(null);
    setActionMessage({
      type: 'success',
      text: `Đã lưu thành công biểu mẫu mới "${newTemplate.templateCode}".`,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div 
        id="template-manager-modal"
        className="bg-white rounded-2xl shadow-2xl border border-[#D9E2EC] w-full max-w-4xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-6 flex flex-col max-h-[90vh]"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#D9E2EC] bg-[#F4F7FA]">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-blue-100 text-[#0B5AA7]">
              <BookOpen className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Quản lý biểu mẫu sổ kế toán</h2>
              <p className="text-xs text-[#64748B]">
                Danh mục biểu mẫu sổ chính thức theo Thông tư 152/2025/TT-BTC và Thông tư 88/2021/TT-BTC
              </p>
            </div>
          </div>
          <button
            id="btn-close-template-manager"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action message banner */}
        {actionMessage && (
          <div className={`px-6 py-3 flex items-center gap-2 text-xs font-medium border-b ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}>
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{actionMessage.text}</span>
          </div>
        )}

        {/* Navigation / Action Bar */}
        <div className="px-6 py-3 border-b border-[#D9E2EC] bg-white flex flex-wrap items-center justify-between gap-3">
          {/* Tabs */}
          <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                filterTab === 'all' ? 'bg-white text-[#0B5AA7] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả ({templates.length})
            </button>
            <button
              onClick={() => setFilterTab('active')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                filterTab === 'active' ? 'bg-white text-[#0B5AA7] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đã kích hoạt ({templates.filter((t) => t.isActive && t.reviewStatus === 'reviewed').length})
            </button>
            <button
              onClick={() => setFilterTab('pending')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                filterTab === 'pending' ? 'bg-white text-amber-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chờ rà soát ({templates.filter((t) => t.reviewStatus === 'pending_review').length})
            </button>
            <button
              onClick={() => setFilterTab('archived')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                filterTab === 'archived' ? 'bg-white text-slate-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tạm ngưng / Lưu trữ
            </button>
          </div>

          {/* Action buttons */}
          <div className="flex items-center space-x-2">
            <label className="inline-flex items-center space-x-2 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-[#0B5AA7] border border-blue-200 rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-xs">
              <Upload className="w-3.5 h-3.5" />
              <span>Nạp từ tệp XLSX mẫu</span>
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={handleFileUpload}
              />
            </label>
            <button
              onClick={() => {
                if (confirm('Khôi phục danh mục biểu mẫu mặc định theo Thông tư 152/2025/TT-BTC & Thông tư 88/2021/TT-BTC?')) {
                  resetToDefaultTemplates();
                  refreshTemplates();
                  setActionMessage({ type: 'success', text: 'Đã khôi phục danh mục biểu mẫu chuẩn.' });
                }
              }}
              title="Khôi phục mặc định"
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body: Template List */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1 bg-[#F4F7FA]">
          {/* Statutory Notice */}
          <div className="bg-amber-50 border border-amber-200 text-amber-900 p-3.5 rounded-xl flex items-start space-x-3 text-xs leading-relaxed">
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Nguyên tắc quản lý biểu mẫu:</strong> Hệ thống chỉ cho phép xuất các mẫu sổ đã được rà soát nguồn pháp lý chính thức. Tuyệt đối không tự động phát sinh hoặc thay đổi biểu mẫu bằng AI. Mọi mẫu sổ cần có căn cứ pháp lý, hiệu lực thi hành và đường dẫn kiểm tra.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {filteredTemplates.map((tpl) => {
              const isReviewed = tpl.reviewStatus === 'reviewed';
              const isConfigured = tpl.isConfigured;

              return (
                <div
                  key={tpl.templateId}
                  className={`bg-white rounded-xl border transition-all p-5 shadow-xs ${
                    tpl.isActive && isReviewed
                      ? 'border-[#0B5AA7]/40 ring-1 ring-[#0B5AA7]/10'
                      : 'border-[#D9E2EC]'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-base text-[#083B66]">
                          {tpl.templateCode}
                        </span>
                        {/* Status Badges */}
                        {tpl.isActive && isReviewed ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                            <Check className="w-3 h-3 text-emerald-600" />
                            Đang kích hoạt
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-600">
                            Tạm ngưng
                          </span>
                        )}

                        {isReviewed ? (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-[#0B5AA7] border border-blue-200">
                            Đã rà soát
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                            Chờ rà soát pháp lý
                          </span>
                        )}

                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                          {tpl.worksheetGroupingRule === 'daily'
                            ? 'Theo ngày phát sinh (Daily)'
                            : tpl.worksheetGroupingRule === 'monthly'
                            ? 'Theo tháng (Monthly)'
                            : tpl.worksheetGroupingRule === 'quarterly'
                            ? 'Theo quý'
                            : 'Toàn bộ kỳ'}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900">{tpl.templateName}</h3>
                      <p className="text-xs text-slate-600 italic">{tpl.legalReferenceTitle}</p>

                      {/* Source Link & Effective Date */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B] pt-1">
                        <span>Số hiệu: <strong className="text-slate-700">{tpl.legalReferenceNumber}</strong></span>
                        <span>Hiệu lực từ: <strong className="text-slate-700">{tpl.effectiveFrom}</strong></span>
                        {tpl.sourceUrl && (
                          <a
                            href={tpl.sourceUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 text-[#0B5AA7] hover:underline font-medium"
                          >
                            <span>{tpl.sourceTitle || 'Nguồn tra cứu chính thức'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      {!isConfigured && (
                        <div className="text-xs text-amber-700 font-medium bg-amber-50/80 p-2 rounded-lg border border-amber-200/60 mt-2">
                          Mẫu sổ này chưa được cấu hình hoặc chưa được rà soát nguồn pháp lý.
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex sm:flex-col items-end gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(tpl)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                          tpl.isActive && isReviewed
                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            : 'bg-[#0B5AA7] hover:bg-[#083B66] text-white shadow-xs'
                        }`}
                      >
                        {tpl.isActive && isReviewed ? (
                          <>
                            <Archive className="w-3.5 h-3.5 text-slate-500" />
                            <span>Tạm ngưng</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5 text-white" />
                            <span>Kích hoạt</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenPlaceholderEditor(tpl)}
                        className="px-3 py-1.5 border border-[#D9E2EC] hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                        <span>Sửa biến mẫu</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[#D9E2EC] bg-[#F4F7FA]">
          <span className="text-xs text-[#64748B]">
            Đang quản lý <strong>{templates.length}</strong> biểu mẫu kế toán
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-sm font-bold transition-colors cursor-pointer shadow-xs"
          >
            Đóng quản lý
          </button>
        </div>
      </div>

      {/* SUB-MODAL 1: Edit Placeholder Variables */}
      {editingTemplate && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#D9E2EC] w-full max-w-lg p-6 space-y-4 animate-in fade-in">
            <div className="flex items-center justify-between border-b border-[#D9E2EC] pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Chỉnh sửa biến thay thế: {editingTemplate.templateCode}
                </h3>
                <p className="text-xs text-[#64748B]">
                  Chỉ cho phép tùy chỉnh định danh biến nội bộ, không thay đổi cấu trúc pháp lý.
                </p>
              </div>
              <button
                onClick={() => setEditingTemplate(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Biến Tên Hộ kinh doanh
                </label>
                <input
                  type="text"
                  value={placeholderForm.businessNamePlaceholder}
                  onChange={(e) =>
                    setPlaceholderForm({ ...placeholderForm, businessNamePlaceholder: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl font-mono text-xs focus:border-[#0B5AA7] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Biến Mã số thuế
                </label>
                <input
                  type="text"
                  value={placeholderForm.taxCodePlaceholder}
                  onChange={(e) =>
                    setPlaceholderForm({ ...placeholderForm, taxCodePlaceholder: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl font-mono text-xs focus:border-[#0B5AA7] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Biến Địa chỉ kinh doanh
                </label>
                <input
                  type="text"
                  value={placeholderForm.addressPlaceholder}
                  onChange={(e) =>
                    setPlaceholderForm({ ...placeholderForm, addressPlaceholder: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl font-mono text-xs focus:border-[#0B5AA7] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Biến Kỳ khai báo
                </label>
                <input
                  type="text"
                  value={placeholderForm.reportingPeriodPlaceholder}
                  onChange={(e) =>
                    setPlaceholderForm({ ...placeholderForm, reportingPeriodPlaceholder: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl font-mono text-xs focus:border-[#0B5AA7] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Biến Người đại diện
                </label>
                <input
                  type="text"
                  value={placeholderForm.representativePlaceholder}
                  onChange={(e) =>
                    setPlaceholderForm({ ...placeholderForm, representativePlaceholder: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl font-mono text-xs focus:border-[#0B5AA7] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-[#D9E2EC]">
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSavePlaceholders}
                className="px-4 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Lưu thay đổi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-MODAL 2: Wizard Upload XLSX Reference */}
      {isUploadWizardOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#D9E2EC] w-full max-w-2xl p-6 space-y-4 animate-in fade-in max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#D9E2EC] pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Cấu hình biểu mẫu từ tệp XLSX: {uploadedFileName}
                </h3>
                <p className="text-xs text-[#64748B]">
                  Bước {wizardStep}/2: {wizardStep === 1 ? 'Thông tin pháp lý bắt buộc' : 'Ánh xạ vị trí và cột dữ liệu'}
                </p>
              </div>
              <button
                onClick={() => setIsUploadWizardOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {wizardStep === 1 ? (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Mã số biểu mẫu *
                    </label>
                    <input
                      type="text"
                      value={newTplCode}
                      onChange={(e) => setNewTplCode(e.target.value)}
                      placeholder="Ví dụ: Mẫu số S1a-HKD"
                      className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Tên biểu mẫu sổ *
                    </label>
                    <input
                      type="text"
                      value={newTplName}
                      onChange={(e) => setNewTplName(e.target.value)}
                      placeholder="Ví dụ: Sổ chi tiết doanh thu bán hàng hóa, dịch vụ"
                      className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Số hiệu văn bản pháp lý *
                    </label>
                    <input
                      type="text"
                      value={newLegalRefNumber}
                      onChange={(e) => setNewLegalRefNumber(e.target.value)}
                      placeholder="Ví dụ: 152/2025/TT-BTC hoặc 88/2021/TT-BTC"
                      className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Ngày hiệu lực (YYYY-MM-DD) *
                    </label>
                    <input
                      type="date"
                      value={newEffectiveFrom}
                      onChange={(e) => setNewEffectiveFrom(e.target.value)}
                      className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Căn cứ pháp lý đầy đủ in trên đầu sổ
                  </label>
                  <input
                    type="text"
                    value={newLegalRefTitle}
                    onChange={(e) => setNewLegalRefTitle(e.target.value)}
                    placeholder="Kèm theo Thông tư số 152/2025/TT-BTC ngày 31 tháng 12 năm 2025 của Bộ trưởng Bộ Tài chính"
                    className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Cơ quan / Tiêu đề nguồn chính thức *
                    </label>
                    <input
                      type="text"
                      value={newSourceTitle}
                      onChange={(e) => setNewSourceTitle(e.target.value)}
                      placeholder="Cổng Thông tin điện tử Bộ Tài chính"
                      className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Đường dẫn nguồn chính thức (URL) *
                    </label>
                    <input
                      type="url"
                      value={newSourceUrl}
                      onChange={(e) => setNewSourceUrl(e.target.value)}
                      placeholder="https://mof.gov.vn/..."
                      className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Quy tắc phân nhóm trang tính
                    </label>
                    <select
                      value={newGroupingRule}
                      onChange={(e) => setNewGroupingRule(e.target.value as WorksheetGroupingRule)}
                      className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none bg-white"
                    >
                      <option value="daily">Theo ngày phát sinh (Mỗi ngày 1 tab + tổng tháng)</option>
                      <option value="monthly">Theo tháng (Mỗi tháng 1 tab)</option>
                      <option value="quarterly">Theo quý (Mỗi quý 1 tab)</option>
                      <option value="none">Chung một trang tính</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Trạng thái rà soát pháp lý *
                    </label>
                    <select
                      value={newReviewStatus}
                      onChange={(e) => setNewReviewStatus(e.target.value as 'reviewed' | 'pending_review')}
                      className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none bg-white"
                    >
                      <option value="pending_review">Chờ rà soát pháp lý (Chưa kích hoạt)</option>
                      <option value="reviewed">Đã rà soát đối chiếu văn bản gốc</option>
                    </select>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="bg-slate-50 p-3 rounded-xl border border-[#D9E2EC] space-y-1">
                  <div className="font-bold text-slate-800">Cấu trúc bảng phát hiện từ tệp Excel:</div>
                  <div>- Dòng tiêu đề bảng phát hiện: <strong>Dòng {parsedStructure?.suggestedHeaderRow}</strong></div>
                  <div>- Dòng bắt đầu dữ liệu phát hiện: <strong>Dòng {parsedStructure?.suggestedDataStartRow}</strong></div>
                  <div>- Số cột dữ liệu: <strong>{parsedStructure?.suggestedColumns.length || 0} cột</strong></div>
                </div>

                <div className="border border-[#D9E2EC] rounded-xl overflow-hidden">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-[#F4F7FA] border-b border-[#D9E2EC] text-slate-700">
                      <tr>
                        <th className="p-2">Mã cột</th>
                        <th className="p-2">Tên hiển thị</th>
                        <th className="p-2">Khóa dữ liệu</th>
                        <th className="p-2">Căn lề</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D9E2EC]">
                      {parsedStructure?.suggestedColumns.map((col, idx) => (
                        <tr key={idx} className="bg-white">
                          <td className="p-2 font-mono font-bold">{col.codeLabel || String.fromCharCode(65 + idx)}</td>
                          <td className="p-2 font-medium">{col.label}</td>
                          <td className="p-2 font-mono text-[#0B5AA7]">{col.key}</td>
                          <td className="p-2">{col.align}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <label className="flex items-center space-x-2 text-xs text-slate-700 cursor-pointer pt-2">
                  <input
                    type="checkbox"
                    checked={newIsActive}
                    onChange={(e) => setNewIsActive(e.target.checked)}
                    className="rounded text-[#0B5AA7] focus:ring-[#0B5AA7]"
                  />
                  <span className="font-semibold">Kích hoạt biểu mẫu này ngay sau khi lưu</span>
                </label>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-[#D9E2EC]">
              {wizardStep === 2 ? (
                <button
                  type="button"
                  onClick={() => setWizardStep(1)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Quay lại
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setIsUploadWizardOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Hủy
                </button>

                {wizardStep === 1 ? (
                  <button
                    type="button"
                    onClick={() => setWizardStep(2)}
                    className="px-4 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold transition-colors"
                  >
                    Tiếp theo: Ánh xạ cột
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSaveNewTemplate}
                    className="px-4 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Lưu biểu mẫu vào danh mục</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
