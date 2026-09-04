import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  FileSpreadsheet,
  Download,
  Building2,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Table,
  Info,
  ExternalLink,
  Settings,
  ShieldCheck,
  Check
} from 'lucide-react';
import { BookEntry, BusinessProfile } from '../types';
import { AccountingTemplateDefinition } from '../types/templateLibrary';
import { getAllTemplates } from '../utils/templateLibraryStorage';
import {
  buildWorkbookFromTemplate,
  downloadXlsxWorkbook,
  getTemplateExportPreview,
  formatVietnameseDate,
  TemplateBusinessExportInfo,
  TemplateExportOptions,
} from '../utils/templateXlsxExporter';
import TemplateManagerModal from './TemplateManagerModal';

interface ExportTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  books: BookEntry[];
  profile: BusinessProfile | null;
}

export default function ExportTemplateModal({
  isOpen,
  onClose,
  books,
  profile,
}: ExportTemplateModalProps) {
  // Load templates from registry
  const [allTemplates, setAllTemplates] = useState<AccountingTemplateDefinition[]>(() => getAllTemplates());
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('s1a-hkd-tt152');

  // Business profile variables (editable for export only)
  const [businessName, setBusinessName] = useState(profile?.name || 'Hộ kinh doanh');
  const [taxCode, setTaxCode] = useState(profile?.taxCode || '');
  const [address, setAddress] = useState(profile?.province ? `Tỉnh/Thành phố: ${profile.province}` : '');
  const [businessLocation, setBusinessLocation] = useState(profile?.province || '');
  const [reportingPeriod, setReportingPeriod] = useState('Tháng 02/2026');
  const [creationDate, setCreationDate] = useState('2026-02-28');
  const [representativeName, setRepresentativeName] = useState('');

  // Date range filters
  const todayStr = new Date().toISOString().slice(0, 10);
  const startOfYear = `${new Date().getFullYear()}-01-01`;
  const [startDate, setStartDate] = useState(startOfYear);
  const [endDate, setEndDate] = useState(todayStr);

  // Options
  const [includeDrafts, setIncludeDrafts] = useState<boolean>(false);

  // Status states
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Secondary modal: Template Manager
  const [showManagerModal, setShowManagerModal] = useState<boolean>(false);

  // Sync profile when opened
  useEffect(() => {
    if (profile) {
      if (profile.name) setBusinessName(profile.name);
      if (profile.taxCode) setTaxCode(profile.taxCode);
      if (profile.province) {
        setAddress(`Tỉnh/Thành phố: ${profile.province}`);
        setBusinessLocation(`Tỉnh/Thành phố: ${profile.province}`);
      }
    }
  }, [profile]);

  const refreshTemplates = () => {
    setAllTemplates(getAllTemplates());
  };

  const selectedTemplate = useMemo(() => {
    return allTemplates.find((t) => t.templateId === selectedTemplateId) || allTemplates[0];
  }, [allTemplates, selectedTemplateId]);

  const isTemplateReady = useMemo(() => {
    if (!selectedTemplate) return false;
    return selectedTemplate.isActive && selectedTemplate.reviewStatus === 'reviewed' && selectedTemplate.isConfigured;
  }, [selectedTemplate]);

  // Compute live preview
  const preview = useMemo(() => {
    if (!selectedTemplate) {
      return {
        totalTransactions: 0,
        totalAmount: 0,
        groupCount: 0,
        groupType: 'trang tính',
        filteredEntries: [],
        validationErrors: ['Không tìm thấy biểu mẫu.'],
      };
    }
    const opts: TemplateExportOptions = {
      includeDrafts,
      includeTotals: true,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    };
    return getTemplateExportPreview(selectedTemplate, books, opts);
  }, [selectedTemplate, books, includeDrafts, startDate, endDate]);

  if (!isOpen) return null;

  const handleExportXlsx = async () => {
    if (!selectedTemplate) return;
    if (!isTemplateReady) {
      setErrorMessage('Mẫu sổ này chưa được cấu hình hoặc chưa được rà soát nguồn pháp lý.');
      return;
    }

    setIsExporting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const businessInfo: TemplateBusinessExportInfo = {
        businessName: businessName.trim() || 'Hộ kinh doanh',
        taxCode: taxCode.trim() || '0000000000',
        address: address.trim() || 'Việt Nam',
        businessLocation: businessLocation.trim() || address.trim() || 'Tại cơ sở kinh doanh',
        reportingPeriod: reportingPeriod.trim() || 'Tháng 02/2026',
        creationDate: creationDate || '2026-02-28',
        representativeName: representativeName.trim() || undefined,
        legalLabel: selectedTemplate.templateCode,
        legalSubtitle: selectedTemplate.legalReferenceTitle,
      };

      const options: TemplateExportOptions = {
        includeDrafts,
        includeTotals: true,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      };

      // Build workbook
      const workbook = buildWorkbookFromTemplate(selectedTemplate, books, businessInfo, options);

      // Clean file name
      const cleanBusName = (businessName || 'HKD')
        .replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1EA0-\u1EF9]/g, '_')
        .slice(0, 24);
      const cleanCode = selectedTemplate.templateCode
        .replace(/[^a-zA-Z0-9]/g, '_')
        .replace(/_+/g, '_');
      const timestamp = new Date().toISOString().slice(0, 10);
      const fileName = `So_${cleanCode}_${cleanBusName}_${timestamp}.xlsx`;

      await downloadXlsxWorkbook(workbook, fileName);
      setSuccessMessage(`Đã xuất thành công tệp Excel: "${fileName}".`);
    } catch (err: any) {
      console.error('Export XLSX error:', err);
      setErrorMessage(err?.message || 'Có lỗi xảy ra khi tạo tệp Excel.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
        <div
          id="export-template-modal"
          className="bg-white rounded-2xl shadow-2xl border border-[#D9E2EC] w-full max-w-4xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-6 flex flex-col max-h-[92vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#D9E2EC] bg-[#F4F7FA]">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 rounded-xl bg-blue-100 text-[#0B5AA7]">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Xuất sổ Excel theo mẫu biểu
                </h2>
                <p className="text-xs text-[#64748B]">
                  Định dạng chuẩn theo Thông tư 152/2025/TT-BTC & Thông tư 88/2021/TT-BTC của Bộ Tài chính
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                id="btn-open-template-manager-from-export"
                onClick={() => setShowManagerModal(true)}
                className="px-3 py-1.5 bg-white border border-[#D9E2EC] hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Settings className="w-3.5 h-3.5 text-[#0B5AA7]" />
                <span>Quản lý biểu mẫu</span>
              </button>

              <button
                id="btn-close-export-modal"
                onClick={onClose}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Messages */}
          {errorMessage && (
            <div className="mx-6 mt-4 p-3 bg-red-50 text-red-800 border border-red-200 rounded-xl text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
          {successMessage && (
            <div className="mx-6 mt-4 p-3 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Modal Body */}
          <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-[#F4F7FA]">
            {/* 1. Template Selection */}
            <div className="bg-white p-5 rounded-2xl border border-[#D9E2EC] shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  1. Chọn biểu mẫu sổ kế toán
                </label>
                <span className="text-[11px] text-[#64748B]">
                  Tổng {allTemplates.length} mẫu trong danh mục
                </span>
              </div>

              {/* Template dropdown / cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {allTemplates.map((tpl) => {
                  const isSelected = tpl.templateId === selectedTemplateId;
                  const isReady = tpl.isActive && tpl.reviewStatus === 'reviewed' && tpl.isConfigured;

                  return (
                    <button
                      key={tpl.templateId}
                      type="button"
                      onClick={() => {
                        setSelectedTemplateId(tpl.templateId);
                        setErrorMessage(null);
                        setSuccessMessage(null);
                      }}
                      className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? 'border-[#0B5AA7] bg-blue-50/40 ring-2 ring-[#0B5AA7]/20'
                          : 'border-[#D9E2EC] bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs text-[#083B66]">
                            {tpl.templateCode}
                          </span>
                          {isReady ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                              Đã rà soát
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                              Chưa cấu hình
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-900 line-clamp-1">
                          {tpl.templateName}
                        </p>
                        <p className="text-[11px] text-[#64748B] line-clamp-1 italic">
                          {tpl.legalReferenceNumber} • {tpl.worksheetGroupingRule === 'daily' ? 'Từng ngày phát sinh' : tpl.worksheetGroupingRule === 'monthly' ? 'Tập hợp theo tháng' : 'Toàn kỳ'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Notice if unreviewed or unconfigured */}
              {!isTemplateReady && (
                <div className="p-3.5 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  <div className="font-semibold">
                    Mẫu sổ này chưa được cấu hình hoặc chưa được rà soát nguồn pháp lý.
                  </div>
                </div>
              )}

              {/* Active template legal reference info */}
              {isTemplateReady && selectedTemplate && (
                <div className="p-3 bg-slate-50 rounded-xl border border-[#D9E2EC] text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div>
                      <strong>Căn cứ pháp lý:</strong> {selectedTemplate.legalReferenceTitle}
                    </div>
                    <div>
                      <strong>Quy cách trang tính:</strong>{' '}
                      {selectedTemplate.worksheetGroupingRule === 'daily'
                        ? 'Mỗi ngày phát sinh lập 1 trang tính (ví dụ 28-02), kèm các trang tính tổng hợp tháng (ví dụ TONG THANG 2).'
                        : 'Mỗi tháng lập 1 trang tính (ví dụ THANG 1, THANG 2...).'}
                    </div>
                  </div>
                  {selectedTemplate.sourceUrl && (
                    <a
                      href={selectedTemplate.sourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-[#0B5AA7] hover:underline font-semibold"
                    >
                      <span>Tra cứu nguồn</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* 2. Business Information Form (Editable for export only) */}
            <div className="bg-white p-5 rounded-2xl border border-[#D9E2EC] shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  2. Thông tin Hộ kinh doanh (Chỉ áp dụng khi xuất sổ)
                </label>
                <span className="text-[11px] text-[#64748B]">
                  Không thay đổi hồ sơ gốc trong hệ thống
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Tên Hộ/Cá nhân kinh doanh *
                  </label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Mã số thuế *
                  </label>
                  <input
                    type="text"
                    value={taxCode}
                    onChange={(e) => setTaxCode(e.target.value)}
                    className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Địa chỉ đăng ký
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Địa điểm kinh doanh
                  </label>
                  <input
                    type="text"
                    value={businessLocation}
                    onChange={(e) => setBusinessLocation(e.target.value)}
                    className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kỳ kê khai hiển thị
                  </label>
                  <input
                    type="text"
                    value={reportingPeriod}
                    onChange={(e) => setReportingPeriod(e.target.value)}
                    placeholder="Tháng 02/2026 hoặc Quý 1/2026"
                    className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Người đại diện hộ kinh doanh
                  </label>
                  <input
                    type="text"
                    value={representativeName}
                    onChange={(e) => setRepresentativeName(e.target.value)}
                    placeholder="Họ và tên người đại diện"
                    className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* 3. Scope & Options */}
            <div className="bg-white p-5 rounded-2xl border border-[#D9E2EC] shadow-xs space-y-3">
              <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                3. Phạm vi thời gian & Tùy chọn chứng từ
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Từ ngày</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Đến ngày</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#D9E2EC] rounded-xl text-xs focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>
              </div>

              {/* Drafts checkbox */}
              <div className="pt-2">
                <label className="inline-flex items-center space-x-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDrafts}
                    onChange={(e) => setIncludeDrafts(e.target.checked)}
                    className="rounded text-[#0B5AA7] focus:ring-[#0B5AA7]"
                  />
                  <span>
                    Bao gồm bản nháp (Mỗi dòng nháp sẽ được đánh dấu rõ ràng là{' '}
                    <strong className="text-amber-700">"BẢN NHÁP"</strong> trong bảng tính)
                  </span>
                </label>
              </div>
            </div>

            {/* 4. Live Preview & Deterministic Verification */}
            <div className="bg-white p-5 rounded-2xl border border-[#D9E2EC] shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  4. Xem trước & Kiểm tra tính toán chính xác
                </label>
                <span className="text-[11px] font-semibold text-[#16875B] flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Đối chiếu số liệu chuẩn xác
                </span>
              </div>

              {/* Summary stat cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-slate-50 p-3 rounded-xl border border-[#D9E2EC]">
                  <p className="text-[11px] text-[#64748B] font-medium">Số chứng từ xuất</p>
                  <p className="text-lg font-bold text-slate-900">
                    {preview.totalTransactions} chứng từ
                  </p>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-[#D9E2EC]">
                  <p className="text-[11px] text-[#64748B] font-medium">Tổng doanh thu xuất</p>
                  <p className="text-lg font-bold text-[#0B5AA7]">
                    {preview.totalAmount.toLocaleString('vi-VN')} đ
                  </p>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-[#D9E2EC]">
                  <p className="text-[11px] text-[#64748B] font-medium">Phân nhóm trang tính</p>
                  <p className="text-lg font-bold text-slate-900">
                    {preview.groupCount} {preview.groupType}
                  </p>
                </div>
              </div>

              {/* Sample preview table */}
              <div className="border border-[#D9E2EC] rounded-xl overflow-hidden text-xs">
                <table className="w-full text-left">
                  <thead className="bg-[#F4F7FA] border-b border-[#D9E2EC] text-slate-700">
                    <tr>
                      <th className="p-2.5">Ngày phát sinh</th>
                      <th className="p-2.5">Số hiệu</th>
                      <th className="p-2.5">Diễn giải giao dịch</th>
                      <th className="p-2.5 text-right">Số tiền (đ)</th>
                      <th className="p-2.5 text-center">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D9E2EC]">
                    {preview.filteredEntries.slice(0, 5).map((entry, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2.5 font-medium">{formatVietnameseDate(entry.transactionDate)}</td>
                        <td className="p-2.5 text-[#64748B]">{entry.documentNumber || '—'}</td>
                        <td className="p-2.5 max-w-[200px] truncate">{entry.description}</td>
                        <td className="p-2.5 text-right font-semibold">
                          {(Number(entry.amount) || 0).toLocaleString('vi-VN')}
                        </td>
                        <td className="p-2.5 text-center">
                          {entry.status === 'draft' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                              BẢN NHÁP
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              ĐÃ GHI SỔ
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {preview.filteredEntries.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-[#64748B]">
                          Không có chứng từ nào phù hợp với phạm vi thời gian đã chọn.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-[#D9E2EC] bg-[#F4F7FA]">
            <div className="text-xs text-[#64748B]">
              Xuất tệp <strong>.XLSX</strong> với phông Times New Roman, cỡ chữ 13pt và công thức tổng cộng.
            </div>

            <div className="flex items-center space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                Hủy
              </button>

              <button
                type="button"
                id="btn-download-template-xlsx"
                disabled={isExporting || !isTemplateReady || preview.filteredEntries.length === 0}
                onClick={handleExportXlsx}
                className={`px-5 py-2.5 rounded-xl font-bold text-xs flex items-center space-x-2 transition-colors cursor-pointer shadow-xs ${
                  isExporting || !isTemplateReady || preview.filteredEntries.length === 0
                    ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                    : 'bg-[#0B5AA7] hover:bg-[#083B66] text-white'
                }`}
              >
                <Download className="w-4 h-4" />
                <span>{isExporting ? 'Đang tạo tệp...' : 'Tải tệp Excel (.XLSX)'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Template Manager Submodal */}
      <TemplateManagerModal
        isOpen={showManagerModal}
        onClose={() => {
          setShowManagerModal(false);
          refreshTemplates();
        }}
        onTemplatesChanged={refreshTemplates}
      />
    </>
  );
}
