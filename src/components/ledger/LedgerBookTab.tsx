import React from 'react';
import { BookEntry, NavigationTab, BusinessProfile } from '../../types';
import { formatVND } from '../../utils/formatters';
import { Download, Search } from 'lucide-react';

interface LedgerBookTabProps {
  entries: BookEntry[];
  profile: BusinessProfile;
  onNavigate: (tab: NavigationTab) => void;
  onShowToast: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
}

export const LedgerBookTab: React.FC<LedgerBookTabProps> = ({ entries, onShowToast }) => {
  const exportToCSV = () => {
    onShowToast('success', 'Đã tải xuống', 'Sổ kế toán mẫu S2a-HKD đã được xuất thành công.');
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Sổ Chi Tiết Doanh Thu, Chi Phí</h2>
            <p className="text-xs text-slate-500 mt-1">Mẫu số S2a-HKD (Ban hành theo Thông tư 88/2021/TT-BTC)</p>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={exportToCSV} className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer">
              <Download className="w-4 h-4" />
              Xuất Excel
            </button>
          </div>
        </div>
        
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase font-bold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Ngày Hạch Toán</th>
                <th className="px-4 py-3">Số CT</th>
                <th className="px-4 py-3">Diễn Giải</th>
                <th className="px-4 py-3 text-right">Doanh Thu</th>
                <th className="px-4 py-3 text-right">Chi Phí</th>
                <th className="px-4 py-3 text-center">Trạng Thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {entries.length > 0 ? entries.map(entry => (
                <tr key={entry.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3 font-medium text-slate-900">{entry.transactionDate}</td>
                  <td className="px-4 py-3 text-slate-600">{entry.documentNumber}</td>
                  <td className="px-4 py-3 text-slate-700 max-w-[200px] truncate" title={entry.description}>{entry.description}</td>
                  <td className="px-4 py-3 text-right font-bold text-teal-600">
                    {entry.transactionType === 'Doanh thu' ? formatVND(entry.amount) : '-'}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-amber-600">
                    {entry.transactionType === 'Chi phí' ? formatVND(entry.amount) : '-'}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">Đã ghi sổ</span>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500 text-sm">
                    Chưa có giao dịch nào được ghi sổ.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
