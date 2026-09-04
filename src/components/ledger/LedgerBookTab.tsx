import React, { useState } from 'react';
import { BookEntry, NavigationTab, BusinessProfile, ExportTemplate } from '../../types';
import { formatVND } from '../../utils/formatters';
import { 
  Download, 
  Search, 
  Filter, 
  Trash2, 
  FileSpreadsheet, 
  TrendingUp, 
  TrendingDown, 
  DollarSign,
  Info,
  Calendar,
  Layers,
  ChevronDown,
  Loader2,
  CheckCircle2
} from 'lucide-react';
import { BUILT_IN_TEMPLATES, generateAndDownloadExcel } from '../../services/excelExportService';
import { dataService } from '../../services/dataService';

interface LedgerBookTabProps {
  entries: BookEntry[];
  profile: BusinessProfile;
  onNavigate: (tab: NavigationTab) => void;
  onShowToast: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
  onDeleteEntry?: (id: string) => void;
}

export const LedgerBookTab: React.FC<LedgerBookTabProps> = ({
  entries,
  profile,
  onNavigate,
  onShowToast,
  onDeleteEntry,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Doanh thu' | 'Chi phí'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'draft'>('all');
  const [selectedTemplate, setSelectedTemplate] = useState<ExportTemplate>(BUILT_IN_TEMPLATES[0]);
  const [includeDraftsInExport, setIncludeDraftsInExport] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  // Filter entries
  const filteredEntries = entries.filter((e) => {
    if (typeFilter !== 'all' && e.transactionType !== typeFilter) return false;
    if (statusFilter !== 'all' && e.status !== statusFilter) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matchDesc = e.description?.toLowerCase().includes(q);
      const matchDoc = e.documentNumber?.toLowerCase().includes(q);
      const matchPartner = e.partnerName?.toLowerCase().includes(q);
      if (!matchDesc && !matchDoc && !matchPartner) return false;
    }
    return true;
  });

  // Calculate totals
  const totalRevenue = filteredEntries
    .filter((e) => e.transactionType === 'Doanh thu')
    .reduce((sum, e) => sum + e.amount, 0);

  const totalExpense = filteredEntries
    .filter((e) => e.transactionType === 'Chi phí')
    .reduce((sum, e) => sum + e.amount, 0);

  const netBalance = totalRevenue - totalExpense;

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const result = await generateAndDownloadExcel(
        selectedTemplate,
        profile,
        entries,
        { includeDrafts: includeDraftsInExport }
      );
      setShowExportModal(false);
      onShowToast(
        'success',
        'Xuất tệp Excel thành công',
        `Đã tải xuống tệp ${result.fileName} với ${result.rowCount} dòng giao dịch.`
      );
    } catch (err: any) {
      console.error('Export error:', err);
      onShowToast('warning', 'Lỗi khi xuất tệp', err.message || 'Không thể tạo tệp Excel.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDelete = async (id: string, docNum: string) => {
    if (window.confirm(`Bạn có chắc muốn xóa chứng từ ${docNum} khỏi sổ kế toán?`)) {
      try {
        await dataService.deleteBookEntry(id);
        if (onDeleteEntry) onDeleteEntry(id);
        onShowToast('info', 'Đã xóa chứng từ', `Chứng từ ${docNum} đã được xóa thành công.`);
      } catch (e: any) {
        onShowToast('warning', 'Lỗi xóa', e.message);
      }
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500 uppercase">Tổng doanh thu</span>
            <p className="text-xl font-bold text-teal-700">{formatVND(totalRevenue)}</p>
            <span className="text-[11px] text-slate-400">Từ các chứng từ bán hàng & dịch vụ</span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500 uppercase">Tổng chi phí</span>
            <p className="text-xl font-bold text-amber-700">{formatVND(totalExpense)}</p>
            <span className="text-[11px] text-slate-400">Bao gồm nguyên vật liệu & quản lý</span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <TrendingDown className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500 uppercase">Chênh lệch Thu - Chi</span>
            <p className={`text-xl font-bold ${netBalance >= 0 ? 'text-[#0B5AA7]' : 'text-red-600'}`}>
              {formatVND(netBalance)}
            </p>
            <span className="text-[11px] text-slate-400">Ước tính lợi nhuận gộp</span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#0B5AA7] flex items-center justify-center">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
        {/* Header with Title & Export Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-[#0B5AA7]" />
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                Sổ Chi Tiết Doanh Thu, Chi Phí
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Mẫu số S2a-HKD (Ban hành theo Thông tư 88/2021/TT-BTC ngày 11/10/2021 của Bộ Tài chính)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowExportModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Xuất Sổ Excel (.XLSX)
            </button>
          </div>
        </div>

        {/* Legal Disclaimer */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-center gap-2">
          <Info className="w-4 h-4 text-[#0F8B8D] shrink-0" />
          <span>
            Thông tin dùng để hỗ trợ tham khảo, cần đối chiếu nguồn chính thức trước khi thực hiện.
          </span>
        </div>

        {/* Search and Filters Bar */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Tìm kiếm theo số CT, diễn giải, đối tác..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0B5AA7]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as any)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none"
            >
              <option value="all">Tất cả loại giao dịch</option>
              <option value="Doanh thu">Chỉ Doanh thu</option>
              <option value="Chi phí">Chỉ Chi phí</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="confirmed">Đã ghi sổ</option>
              <option value="draft">Bản nháp</option>
            </select>
          </div>
        </div>

        {/* Table of Entries */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase">
              <tr>
                <th className="px-3 py-3 w-12 text-center">STT</th>
                <th className="px-3 py-3">Ngày HT</th>
                <th className="px-3 py-3">Số CT</th>
                <th className="px-4 py-3">Diễn giải nội dung</th>
                <th className="px-3 py-3 text-right">Doanh thu (VND)</th>
                <th className="px-3 py-3 text-right">Chi phí (VND)</th>
                <th className="px-3 py-3">Đối tác / Ghi chú</th>
                <th className="px-3 py-3 text-center">Trạng thái</th>
                <th className="px-3 py-3 text-center w-12">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredEntries.length > 0 ? (
                filteredEntries.map((entry, idx) => {
                  const isRev = entry.transactionType === 'Doanh thu';
                  const isExp = entry.transactionType === 'Chi phí';
                  const isConfirmed = entry.status === 'confirmed';

                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-3 py-3 text-center text-slate-400 font-medium">{idx + 1}</td>
                      <td className="px-3 py-3 font-medium text-slate-900">{entry.transactionDate}</td>
                      <td className="px-3 py-3 text-slate-700 font-mono text-[11px]">{entry.documentNumber}</td>
                      <td
                        className="px-4 py-3 text-slate-800 max-w-[280px] truncate"
                        title={entry.description}
                      >
                        {entry.description}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-teal-700">
                        {isRev ? formatVND(entry.amount) : '-'}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-amber-700">
                        {isExp ? formatVND(entry.amount) : '-'}
                      </td>
                      <td className="px-3 py-3 text-slate-600 max-w-[150px] truncate">
                        {entry.partnerName || entry.paymentMethod || '-'}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            isConfirmed
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isConfirmed ? 'Đã ghi sổ' : 'Bản nháp'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <button
                          onClick={() => handleDelete(entry.id, entry.documentNumber)}
                          className="text-slate-400 hover:text-red-600 transition-colors p-1 cursor-pointer"
                          title="Xóa dòng này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400 text-xs">
                    Không tìm thấy giao dịch nào phù hợp với điều kiện tìm kiếm.
                  </td>
                </tr>
              )}
            </tbody>
            {filteredEntries.length > 0 && (
              <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200 text-slate-900">
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-center uppercase">
                    Tổng cộng ({filteredEntries.length} giao dịch)
                  </td>
                  <td className="px-3 py-3 text-right text-teal-800 font-bold">
                    {formatVND(totalRevenue)}
                  </td>
                  <td className="px-3 py-3 text-right text-amber-800 font-bold">
                    {formatVND(totalExpense)}
                  </td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* EXPORT EXCEL MODAL */}
      {showExportModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[#0B5AA7]" />
                <h3 className="font-bold text-slate-900 text-base">Cấu hình xuất tệp Sổ Excel (.XLSX)</h3>
              </div>
              <button
                onClick={() => setShowExportModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase">
                  Chọn mẫu biểu sổ kế toán quy định
                </label>
                <div className="space-y-2">
                  {BUILT_IN_TEMPLATES.map((tpl) => (
                    <label
                      key={tpl.id}
                      className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                        selectedTemplate.id === tpl.id
                          ? 'border-[#0B5AA7] bg-blue-50/40 shadow-xs'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="exportTemplate"
                        checked={selectedTemplate.id === tpl.id}
                        onChange={() => setSelectedTemplate(tpl)}
                        className="mt-1 text-[#0B5AA7]"
                      />
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-slate-900">{tpl.templateName}</p>
                        <p className="text-[11px] text-slate-500">{tpl.legalReferenceNumber} • {tpl.applicableScenario}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label className="text-xs font-bold text-slate-700 uppercase">Thông tin hộ kinh doanh trên sổ</label>
                <div className="p-3 bg-slate-50 rounded-xl text-xs space-y-1 text-slate-600 border border-slate-200">
                  <p><span className="font-semibold text-slate-800">Tên hộ KD:</span> {profile.name || '(Chưa cập nhật)'}</p>
                  <p><span className="font-semibold text-slate-800">Mã số thuế:</span> {profile.taxCode || '(Chưa cập nhật)'}</p>
                  <p><span className="font-semibold text-slate-800">Địa chỉ:</span> {profile.province || '(Chưa cập nhật)'}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="includeDrafts"
                  checked={includeDraftsInExport}
                  onChange={(e) => setIncludeDraftsInExport(e.target.checked)}
                  className="rounded text-[#0B5AA7] cursor-pointer"
                />
                <label htmlFor="includeDrafts" className="text-xs text-slate-700 cursor-pointer">
                  Bao gồm cả các chứng từ ở trạng thái bản nháp (mặc định chỉ xuất chứng từ đã ghi sổ)
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                onClick={() => setShowExportModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                onClick={handleExport}
                disabled={isExporting}
                className="px-5 py-2.5 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {isExporting ? 'Đang tạo tệp Excel...' : 'Tải xuống tệp .XLSX'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
