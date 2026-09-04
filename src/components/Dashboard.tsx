import React from 'react';
import { FileText, Clock, AlertTriangle, CheckCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import { useAppContext } from '../context/AppContext';

export default function Dashboard() {
  const { metrics, setActiveTab, books, profile, storageMode } = useAppContext();

  const recentTransactions = books.slice(0, 4);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Tổng quan Kế toán Hộ kinh doanh</h1>
          <p className="text-[#64748B] mt-1">Xin chào, Hộ kinh doanh {profile?.name || (storageMode === 'local' ? 'Hoa Lan (Demo)' : 'Chưa cập nhật')}. Trợ lý AI sẵn sàng hỗ trợ bạn lập sổ kế toán theo Thông tư 152/2025/TT-BTC.</p>
        </div>
        <button 
          onClick={() => setActiveTab('processor')}
          className="bg-[#0B5AA7] hover:bg-[#083B66] text-white px-6 py-3 rounded-xl font-bold text-sm shadow-sm transition-colors flex items-center justify-center gap-2"
        >
          <FileText className="w-5 h-5" />
          <span>Xử lý chứng từ mới</span>
        </button>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#083B66] text-white rounded-2xl p-6 shadow-sm border border-[#083B66]">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-200">Chứng từ đã xử lý</p>
              <h3 className="text-3xl font-bold mt-2">{metrics?.totalDocumentsProcessed || 0}</h3>
              <p className="text-xs text-slate-300 mt-1">Trong kỳ kế toán</p>
            </div>
            <div className="p-3 bg-white/10 rounded-xl text-teal-300">
              <FileText className="w-6 h-6" />
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-[#D9E2EC]">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Bản ghi chờ rà soát</p>
              <h3 className="text-3xl font-bold text-[#D97706] mt-2">
                {books.filter(b => b.status === 'draft').length}
              </h3>
              <p className="text-xs text-[#64748B] mt-1">Cần người dùng kiểm tra</p>
            </div>
            <div className="p-3 bg-amber-50 rounded-xl text-[#D97706] border border-amber-200">
              <AlertTriangle className="w-6 h-6" />
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-[#D9E2EC]">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Thời gian tiết kiệm</p>
              <h3 className="text-3xl font-bold text-[#0F8B8D] mt-2">
                {Math.floor((metrics?.minutesSaved || 0) / 60)}h {(metrics?.minutesSaved || 0) % 60}p
              </h3>
              <p className="text-xs text-[#64748B] mt-1">So với nhập tay thủ công</p>
            </div>
            <div className="p-3 bg-teal-50 rounded-xl text-[#0F8B8D] border border-teal-200">
              <Clock className="w-6 h-6" />
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-[#D9E2EC]">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Tỷ lệ ghi sổ hoàn tất</p>
              <h3 className="text-3xl font-bold text-[#16875B] mt-2">{metrics?.workflowCompletionRate || 0}%</h3>
              <p className="text-xs text-[#64748B] mt-1">Đã qua rà soát hợp lệ</p>
            </div>
            <div className="p-3 bg-green-50 rounded-xl text-[#16875B] border border-green-200">
              <ShieldCheck className="w-6 h-6" />
            </div>
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden">
        <div className="p-4 border-b border-[#D9E2EC] flex justify-between items-center bg-[#F4F7FA]">
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Chứng từ vừa ghi sổ gần đây</h4>
          <button 
            onClick={() => setActiveTab('book')}
            className="text-xs text-[#0B5AA7] font-bold hover:underline flex items-center gap-1"
          >
            <span>Xem toàn bộ sổ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="divide-y divide-[#D9E2EC]">
          {recentTransactions.map(t => (
            <div key={t.id} className="p-4 flex items-center justify-between hover:bg-[#F4F7FA] transition-colors">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  t.transactionType === 'Doanh thu' 
                    ? 'bg-green-50 text-[#16875B] border border-green-200' 
                    : 'bg-rose-50 text-[#C0392B] border border-rose-200'
                }`}>
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800">{t.description}</p>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {new Date(t.transactionDate).toLocaleDateString('vi-VN')} • Số CT: {t.documentNumber} • {t.paymentMethod}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <span className={`text-sm font-bold ${
                  t.transactionType === 'Doanh thu' ? 'text-[#16875B]' : 'text-[#C0392B]'
                }`}>
                  {t.transactionType === 'Doanh thu' ? '+' : '-'}{t.amount.toLocaleString('vi-VN')} đ
                </span>
                <p className="text-[11px] text-[#64748B]">
                  {t.status === 'confirmed' ? 'Đã ghi sổ' : 'Bản nháp'}
                </p>
              </div>
            </div>
          ))}
          {recentTransactions.length === 0 && (
            <div className="p-8 text-center text-[#64748B]">
              Chưa có giao dịch nào. Hãy tải chứng từ lên để bắt đầu trích xuất.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
