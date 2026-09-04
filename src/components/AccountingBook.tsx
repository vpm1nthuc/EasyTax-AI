import React, { useState } from 'react';
import { Download, Search, Filter, CheckCircle, Clock, Calendar, AlertCircle, Trash2, FileSpreadsheet, Settings } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import ExportTemplateModal from './ExportTemplateModal';
import TemplateManagerModal from './TemplateManagerModal';

export default function AccountingBook() {
  const { books, profile, authLoading, authError, deleteBookEntry } = useAppContext();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showManagerModal, setShowManagerModal] = useState(false);

  const filteredBooks = books.filter(b => {
    const matchesSearch = b.description.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          b.documentNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          b.partnerTaxCode.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || b.status === statusFilter;
    const matchesType = typeFilter === 'all' || b.transactionType === typeFilter;
    
    let matchesDate = true;
    if (startDate || endDate) {
      const bDate = new Date(b.transactionDate);
      const sDate = startDate ? new Date(startDate) : null;
      const eDate = endDate ? new Date(endDate) : null;
      
      if (sDate && bDate < sDate) matchesDate = false;
      if (eDate && bDate > eDate) matchesDate = false;
    }
    
    return matchesSearch && matchesStatus && matchesType && matchesDate;
  });

  const handleExportCsv = () => {
    // Generate CSV UTF-8 with BOM for Vietnamese Excel compatibility
    const headers = [
      'Ngày ghi sổ',
      'Số chứng từ',
      'Nội dung diễn giải',
      'Loại giao dịch',
      'Hình thức thanh toán',
      'Số tiền (VND)',
      'Tên đối tác',
      'Mã số thuế đối tác',
      'Trạng thái'
    ];
    
    const escapeCsv = (str: string | undefined | null) => {
      if (!str) return '""';
      return `"${str.toString().replace(/"/g, '""').replace(/\n/g, ' ')}"`;
    };
    
    const rows = filteredBooks.map(b => [
      escapeCsv(b.transactionDate),
      escapeCsv(b.documentNumber),
      escapeCsv(b.description),
      escapeCsv(b.transactionType),
      escapeCsv(b.paymentMethod),
      b.amount,
      escapeCsv(b.partnerName),
      escapeCsv(b.partnerTaxCode),
      escapeCsv(b.status === 'confirmed' ? 'Đã ghi sổ' : 'Bản nháp')
    ]);
    
    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `so_ke_toan_S1_HKD_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDelete = async (id: string) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa chứng từ này không?')) {
      setIsDeleting(id);
      try {
        await deleteBookEntry(id);
      } catch (error) {
        console.error('Delete error', error);
        alert('Có lỗi xảy ra khi xóa chứng từ.');
      } finally {
        setIsDeleting(null);
      }
    }
  };

  const totalRevenue = filteredBooks
    .filter(b => b.transactionType === 'Doanh thu')
    .reduce((sum, b) => sum + (b.amount || 0), 0);

  const totalExpense = filteredBooks
    .filter(b => b.transactionType === 'Chi phí')
    .reduce((sum, b) => sum + (b.amount || 0), 0);

  if (authLoading) {
    return <div className="p-8 text-center text-slate-500">Đang tải dữ liệu sổ kế toán...</div>;
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Sổ kế toán (Mẫu S1-HKD)</h1>
          <p className="text-[#64748B] mt-1">
            Sổ chi tiết doanh thu, chi phí kinh doanh theo Thông tư 152/2025/TT-BTC của Bộ Tài chính.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button 
            id="btn-open-export-template-modal"
            onClick={() => setShowExportModal(true)}
            className="bg-[#0B5AA7] hover:bg-[#083B66] text-white px-4 py-2.5 rounded-xl font-semibold shadow-sm flex items-center space-x-2 transition-colors text-sm cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Xuất sổ Excel theo mẫu</span>
          </button>
          <button 
            id="btn-open-template-manager"
            onClick={() => setShowManagerModal(true)}
            className="bg-white border border-[#D9E2EC] hover:bg-[#F4F7FA] text-slate-700 px-4 py-2.5 rounded-xl font-semibold shadow-sm flex items-center space-x-2 transition-colors text-sm cursor-pointer"
          >
            <Settings className="w-4 h-4 text-[#0B5AA7]" />
            <span>Quản lý biểu mẫu sổ</span>
          </button>
          <button 
            id="btn-export-csv"
            onClick={handleExportCsv}
            className="bg-white border border-[#D9E2EC] hover:bg-[#F4F7FA] text-slate-700 px-4 py-2.5 rounded-xl font-semibold shadow-sm flex items-center space-x-2 transition-colors text-sm cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#0B5AA7]" />
            <span>Xuất tệp CSV (Excel)</span>
          </button>
        </div>
      </div>

      {authError && (
         <div className="p-4 bg-red-50 text-red-700 border border-red-200 rounded-xl flex items-center gap-3">
           <AlertCircle className="w-5 h-5 shrink-0" />
           <p className="text-sm">{authError}</p>
         </div>
      )}

      {/* Summary Chips */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-[#D9E2EC] shadow-sm">
          <p className="text-xs text-[#64748B] font-semibold uppercase tracking-wider">Tổng Doanh thu (Đang chọn)</p>
          <p className="text-2xl font-black text-[#16875B] mt-1">
            {totalRevenue.toLocaleString('vi-VN')} đ
          </p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#D9E2EC] shadow-sm">
          <p className="text-xs text-[#64748B] font-semibold uppercase tracking-wider">Tổng Chi phí (Đang chọn)</p>
          <p className="text-2xl font-black text-[#C0392B] mt-1">
            {totalExpense.toLocaleString('vi-VN')} đ
          </p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#D9E2EC] shadow-sm">
          <p className="text-xs text-[#64748B] font-semibold uppercase tracking-wider">Chênh lệch Thu - Chi</p>
          <p className={`text-2xl font-black mt-1 ${totalRevenue >= totalExpense ? 'text-[#0F8B8D]' : 'text-amber-700'}`}>
            {(totalRevenue - totalExpense).toLocaleString('vi-VN')} đ
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden">
        <div className="p-4 border-b border-[#D9E2EC] bg-[#F4F7FA] grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="relative md:col-span-4">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 transform -translate-y-1/2" />
            <input 
              type="text" 
              placeholder="Tìm theo số chứng từ, MST..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-[#D9E2EC] rounded-xl text-sm focus:border-[#0B5AA7] focus:outline-none"
            />
          </div>
          <div className="relative md:col-span-2">
            <select 
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full appearance-none bg-white border border-[#D9E2EC] rounded-xl px-4 py-2 pr-8 text-sm focus:border-[#0B5AA7] focus:outline-none font-medium text-slate-700"
            >
              <option value="all">Mọi trạng thái</option>
              <option value="confirmed">Đã ghi sổ</option>
              <option value="draft">Bản nháp</option>
            </select>
            <Filter className="w-3.5 h-3.5 text-[#64748B] absolute right-3.5 top-1/2 transform -translate-y-1/2 pointer-events-none" />
          </div>
          <div className="relative md:col-span-2">
            <select 
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full appearance-none bg-white border border-[#D9E2EC] rounded-xl px-4 py-2 pr-8 text-sm focus:border-[#0B5AA7] focus:outline-none font-medium text-slate-700"
            >
              <option value="all">Mọi giao dịch</option>
              <option value="Doanh thu">Doanh thu</option>
              <option value="Chi phí">Chi phí</option>
            </select>
            <Filter className="w-3.5 h-3.5 text-[#64748B] absolute right-3.5 top-1/2 transform -translate-y-1/2 pointer-events-none" />
          </div>
          <div className="relative md:col-span-2 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#64748B]" />
            <input 
              type="date" 
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full bg-white border border-[#D9E2EC] rounded-xl px-2 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none"
            />
          </div>
          <div className="relative md:col-span-2 flex items-center gap-2">
            <span className="text-[#64748B] text-sm">đến</span>
            <input 
              type="date" 
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full bg-white border border-[#D9E2EC] rounded-xl px-2 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#F4F7FA] border-b border-[#D9E2EC] text-[#64748B] text-xs uppercase font-bold tracking-wider">
                <th className="px-6 py-3.5 whitespace-nowrap">Ngày tháng</th>
                <th className="px-6 py-3.5 whitespace-nowrap">Số chứng từ</th>
                <th className="px-6 py-3.5 min-w-[220px]">Diễn giải nghiệp vụ</th>
                <th className="px-6 py-3.5 whitespace-nowrap text-right">Doanh thu</th>
                <th className="px-6 py-3.5 whitespace-nowrap text-right">Chi phí</th>
                <th className="px-6 py-3.5 whitespace-nowrap">Thanh toán</th>
                <th className="px-6 py-3.5 whitespace-nowrap">Trạng thái</th>
                <th className="px-6 py-3.5 whitespace-nowrap text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9E2EC]">
              {filteredBooks.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#F4F7FA]/70 transition-colors">
                  <td className="px-6 py-4 text-slate-700 whitespace-nowrap font-medium">
                    {new Date(entry.transactionDate).toLocaleDateString('vi-VN')}
                  </td>
                  <td className="px-6 py-4 text-slate-900 font-bold whitespace-nowrap">
                    {entry.documentNumber}
                    {entry.source === 'sample' && <span className="ml-2 px-1.5 py-0.5 bg-indigo-100 text-indigo-700 text-[10px] rounded">Demo</span>}
                  </td>
                  <td className="px-6 py-4 text-slate-800">
                    <p className="font-medium">{entry.description}</p>
                    {entry.partnerName && (
                      <p className="text-xs text-[#64748B] mt-0.5">Đối tác: {entry.partnerName}</p>
                    )}
                    {entry.partnerTaxCode && (
                      <p className="text-xs text-[#64748B]">MST: {entry.partnerTaxCode}</p>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right font-bold text-[#16875B] whitespace-nowrap">
                    {entry.transactionType === 'Doanh thu' ? `${entry.amount.toLocaleString('vi-VN')} đ` : '-'}
                  </td>
                  <td className="px-6 py-4 text-right font-bold text-[#C0392B] whitespace-nowrap">
                    {entry.transactionType === 'Chi phí' ? `${entry.amount.toLocaleString('vi-VN')} đ` : '-'}
                  </td>
                  <td className="px-6 py-4 text-slate-700 whitespace-nowrap text-xs">
                    <span className="px-2 py-1 rounded bg-[#F4F7FA] border border-[#D9E2EC]">
                      {entry.paymentMethod || 'Không rõ'}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {entry.status === 'confirmed' ? (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-green-50 text-[#16875B] border border-green-200">
                        <CheckCircle className="w-3.5 h-3.5 mr-1" /> Đã ghi sổ
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-[#D97706] border border-amber-200">
                        <Clock className="w-3.5 h-3.5 mr-1" /> Bản nháp
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => handleDelete(entry.id)}
                      disabled={isDeleting === entry.id}
                      className="text-slate-400 hover:text-red-500 transition-colors p-1"
                      title="Xóa chứng từ"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredBooks.length === 0 && books.length > 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-[#64748B]">
                    Không tìm thấy chứng từ nào phù hợp với bộ lọc.
                  </td>
                </tr>
              )}
              {books.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-[#64748B]">
                    Chưa có chứng từ nào được ghi sổ. Hãy chuyển sang phần Xử lý chứng từ.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-[#D9E2EC] bg-[#F4F7FA] text-xs text-[#64748B] flex justify-between items-center">
          <span>Hiển thị {filteredBooks.length} / {books.length} chứng từ</span>
          <span>Sổ kế toán (Mẫu S1-HKD)</span>
        </div>
      </div>

      {/* Modal Xuất sổ theo mẫu biểu */}
      <ExportTemplateModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        books={filteredBooks}
        profile={profile}
      />

      {/* Modal Quản lý biểu mẫu sổ */}
      <TemplateManagerModal
        isOpen={showManagerModal}
        onClose={() => setShowManagerModal(false)}
      />
    </div>
  );
}
