import React, { useState } from 'react';
import { BusinessProfile, BookEntry, NavigationTab } from '../../types';
import { UploadCloud, CheckCircle, ArrowRight, Loader2, Sparkles, FileText, FileDown } from 'lucide-react';
import { formatVND } from '../../utils/formatters';

interface DocumentWorkflowProps {
  currentProfile: BusinessProfile;
  onUpdateProfile: (p: BusinessProfile) => void;
  onEntryAdded: (entry: BookEntry) => void;
  onNavigate: (tab: NavigationTab) => void;
  onShowToast: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
}

export const DocumentWorkflow: React.FC<DocumentWorkflowProps> = ({ onEntryAdded, onNavigate, onShowToast }) => {
  const [step, setStep] = useState<number>(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const [extractedData, setExtractedData] = useState<Partial<BookEntry> | null>(null);

  const handleMockExtract = () => {
    setIsProcessing(true);
    // Simulate AI extraction
    setTimeout(() => {
      setExtractedData({
        transactionDate: '2026-09-03',
        documentNumber: 'HD001254',
        description: 'Bán 20 set chè dưỡng nhan',
        transactionType: 'Doanh thu',
        paymentMethod: 'Chuyển khoản',
        amount: 5600000,
        partnerName: 'Công ty TNHH ABC',
        partnerTaxCode: '0312345678',
      });
      setIsProcessing(false);
      setStep(2);
      onShowToast('success', 'Trích xuất thành công', 'AI đã đọc thành công dữ liệu từ chứng từ mẫu.');
    }, 1500);
  };

  const handleConfirm = () => {
    if (!extractedData) return;
    const newEntry: BookEntry = {
      id: `entry-${Date.now()}`,
      status: 'confirmed',
      transactionDate: extractedData.transactionDate || '',
      documentNumber: extractedData.documentNumber || '',
      description: extractedData.description || '',
      transactionType: extractedData.transactionType || 'Doanh thu',
      paymentMethod: extractedData.paymentMethod || 'Chuyển khoản',
      amount: extractedData.amount || 0,
      partnerName: extractedData.partnerName || '',
      partnerTaxCode: extractedData.partnerTaxCode || '',
    };
    onEntryAdded(newEntry);
    setStep(3);
  };

  return (
    <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sm:p-10 animate-fadeIn min-h-[500px]">
      {/* Steps Header */}
      <div className="flex items-center justify-between mb-8">
        {[1, 2, 3].map(s => (
          <div key={s} className="flex flex-col items-center gap-2 relative z-10 flex-1">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${step >= s ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-400'}`}>
              {s}
            </div>
            <span className={`text-xs font-semibold ${step >= s ? 'text-slate-900' : 'text-slate-400'}`}>
              {s === 1 ? 'Tải lên' : s === 2 ? 'Kiểm tra' : 'Thành công'}
            </span>
          </div>
        ))}
      </div>

      {step === 1 && (
        <div className="text-center space-y-6 animate-fadeIn">
          <div className="border-2 border-dashed border-slate-200 rounded-2xl p-12 bg-slate-50 flex flex-col items-center">
            <UploadCloud className="w-12 h-12 text-slate-400 mb-4" />
            <p className="text-sm font-semibold text-slate-700">Kéo thả chứng từ vào đây, hoặc click để chọn tệp</p>
            <p className="text-xs text-slate-500 mt-2">Hỗ trợ Hình ảnh (JPG, PNG), PDF, Excel, CSV</p>
          </div>
          <div className="flex items-center justify-center gap-4">
            <button
              onClick={handleMockExtract}
              disabled={isProcessing}
              className="bg-slate-900 text-white px-6 py-2.5 rounded-xl text-sm font-bold shadow-md hover:bg-slate-800 disabled:opacity-70 flex items-center gap-2 cursor-pointer transition-all"
            >
              {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-teal-400" />}
              {isProcessing ? 'AI đang phân tích...' : 'Dùng chứng từ mẫu'}
            </button>
          </div>
        </div>
      )}

      {step === 2 && extractedData && (
        <div className="space-y-6 animate-fadeIn">
          <div className="bg-amber-50 text-amber-900 p-4 rounded-xl text-sm flex gap-3 border border-amber-200">
            <Sparkles className="w-5 h-5 text-amber-600 shrink-0" />
            <p><strong>KêDễ AI:</strong> Tôi đã trích xuất dữ liệu với độ tự tin 94%. Vui lòng kiểm tra lại thông tin trước khi ghi sổ.</p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase">Ngày giao dịch</label>
              <input type="date" className="w-full p-2.5 rounded-xl border border-slate-300 text-sm" value={extractedData.transactionDate} readOnly />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase">Số chứng từ</label>
              <input type="text" className="w-full p-2.5 rounded-xl border border-slate-300 text-sm" value={extractedData.documentNumber} readOnly />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Diễn giải</label>
              <input type="text" className="w-full p-2.5 rounded-xl border border-slate-300 text-sm" value={extractedData.description} readOnly />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase">Số tiền (VNĐ)</label>
              <input type="text" className="w-full p-2.5 rounded-xl border border-slate-300 text-sm font-semibold" value={formatVND(extractedData.amount || 0)} readOnly />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase">Loại giao dịch</label>
              <input type="text" className="w-full p-2.5 rounded-xl border border-slate-300 text-sm" value={extractedData.transactionType} readOnly />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase">Đối tác</label>
              <input type="text" className="w-full p-2.5 rounded-xl border border-slate-300 text-sm" value={extractedData.partnerName} readOnly />
            </div>
            <div className="space-y-1.5 relative">
              <label className="text-xs font-bold text-slate-700 uppercase flex justify-between">
                Mã số thuế <span className="text-amber-600 lowercase bg-amber-100 px-1 rounded">Cần xác nhận</span>
              </label>
              <input type="text" className="w-full p-2.5 rounded-xl border-2 border-amber-400 text-sm bg-amber-50 focus:outline-none" value={extractedData.partnerTaxCode} readOnly />
            </div>
          </div>

          <div className="flex gap-3 pt-4 border-t border-slate-100">
            <button onClick={() => setStep(1)} className="px-6 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors">
              Hủy
            </button>
            <div className="flex-1"></div>
            <button onClick={handleConfirm} className="bg-teal-600 hover:bg-teal-700 text-white px-6 py-2.5 rounded-xl text-sm font-bold shadow-md hover:shadow-teal-600/30 cursor-pointer transition-all flex items-center gap-2">
              <CheckCircle className="w-4 h-4" />
              Xác nhận & Ghi sổ
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="text-center space-y-6 animate-fadeIn py-8">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle className="w-8 h-8" />
          </div>
          <h3 className="text-2xl font-bold text-slate-900">Ghi sổ thành công!</h3>
          <p className="text-slate-600 text-sm">Giao dịch đã được cập nhật vào Sổ chi tiết doanh thu (S2a-HKD).</p>
          
          <div className="flex justify-center gap-4 pt-4">
            <button onClick={() => setStep(1)} className="px-6 py-2.5 rounded-xl text-sm font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer">
              Xử lý tiếp
            </button>
            <button onClick={() => onNavigate('ledger')} className="px-6 py-2.5 rounded-xl text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 transition-all shadow-md cursor-pointer flex items-center gap-2">
              <BookOpen className="w-4 h-4" />
              Xem sổ kế toán
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// Quick missing icon import fix for BookOpen
import { BookOpen } from 'lucide-react';
