import React from 'react';
import { BusinessProfile, BookEntry, NavigationTab } from '../../types';
import { 
  Building2, 
  FileText, 
  TrendingUp, 
  TrendingDown, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  ArrowRight, 
  Edit3, 
  Plus, 
  FileSpreadsheet, 
  BookOpen,
  Store
} from 'lucide-react';
import { formatVND } from '../../utils/formatters';
import { dataService } from '../../services/dataService';

interface OverviewTabProps {
  profile: BusinessProfile;
  entries: BookEntry[];
  onNavigate: (tab: NavigationTab) => void;
  onStartNewWorkflow: () => void;
  onEditProfile: () => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  profile,
  entries,
  onNavigate,
  onStartNewWorkflow,
  onEditProfile,
}) => {
  const metrics = dataService.calculateDashboardMetrics(entries);
  const now = new Date();
  const currentMonthLabel = `Tháng ${now.getMonth() + 1}/${now.getFullYear()}`;

  const displayName = profile.businessName || profile.name || 'Hộ kinh doanh';

  return (
    <div className="space-y-6 animate-fadeIn max-w-5xl mx-auto">
      {/* PROFILE SUMMARY CARD */}
      <div className="bg-white rounded-2xl border border-[#D9E2EC] p-6 sm:p-7 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#0B5AA7] flex items-center justify-center shrink-0 border border-blue-100">
              <Store className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-[#083B66]">
                  {displayName}
                </h1>
                {profile.businessType && (
                  <span className="text-[11px] font-bold text-[#0B5AA7] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100">
                    {profile.businessType}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-[#64748B] pt-1">
                <p>
                  <span className="font-semibold text-[#1F2937]">Mã số thuế:</span>{' '}
                  <span className="font-mono text-[#083B66] font-bold">{profile.taxCode}</span>
                </p>
                <p>
                  <span className="font-semibold text-[#1F2937]">Chủ hộ:</span>{' '}
                  <span>{profile.ownerFullName || 'Chưa cập nhật'}</span>
                </p>
                <p className="sm:col-span-2">
                  <span className="font-semibold text-[#1F2937]">Địa chỉ:</span>{' '}
                  <span>{profile.businessAddress || profile.province || 'Chưa cập nhật'}</span>
                </p>
                <p className="sm:col-span-2">
                  <span className="font-semibold text-[#1F2937]">Ngành nghề chính:</span>{' '}
                  <span>{profile.industry || 'Chưa cập nhật'}</span>
                </p>
                {profile.registrationNumber && (
                  <p className="sm:col-span-2">
                    <span className="font-semibold text-[#1F2937]">Số GCN ĐKHKD:</span>{' '}
                    <span>{profile.registrationNumber}</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onEditProfile}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-[#0B5AA7] bg-blue-50 hover:bg-blue-100/80 border border-blue-200 transition-colors shrink-0 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Chỉnh sửa thông tin HKD</span>
          </button>
        </div>
      </div>

      {/* MONTHLY SUMMARY METRICS */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-[#1F2937] uppercase tracking-wider">
            Tình hình sổ sách {currentMonthLabel}
          </h2>
          <span className="text-xs text-[#64748B]">Cập nhật theo thời gian thực</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* DOANH THU */}
          <div className="bg-white rounded-2xl p-5 border border-[#D9E2EC] shadow-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748B]">Doanh thu tháng</span>
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#16875B] flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xl font-bold text-[#16875B] tracking-tight">
              {formatVND(metrics.currentMonthRevenue)}
            </p>
            <p className="text-[11px] text-[#64748B]">
              Lũy kế toàn bộ: {formatVND(metrics.totalRevenue)}
            </p>
          </div>

          {/* CHI PHÍ */}
          <div className="bg-white rounded-2xl p-5 border border-[#D9E2EC] shadow-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748B]">Chi phí tháng</span>
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#D97706] flex items-center justify-center">
                <TrendingDown className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xl font-bold text-[#D97706] tracking-tight">
              {formatVND(metrics.currentMonthExpense)}
            </p>
            <p className="text-[11px] text-[#64748B]">
              Lũy kế toàn bộ: {formatVND(metrics.totalExpense)}
            </p>
          </div>

          {/* ĐÃ VÀO SỔ */}
          <div 
            onClick={() => onNavigate('ledger')}
            className="bg-white rounded-2xl p-5 border border-[#D9E2EC] shadow-xs space-y-1 cursor-pointer hover:border-[#0B5AA7] transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748B]">Đã vào Sổ S2a</span>
              <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#0B5AA7] flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xl font-bold text-[#0B5AA7] tracking-tight">
              {metrics.currentMonthConfirmedCount} <span className="text-xs font-normal text-[#64748B]">chứng từ</span>
            </p>
            <p className="text-[11px] text-[#0B5AA7] font-medium flex items-center gap-1">
              <span>Xem Sổ chi tiết</span>
              <ArrowRight className="w-3 h-3" />
            </p>
          </div>

          {/* CHỨNG TỪ NHÁP */}
          <div 
            onClick={() => onNavigate('ledger')}
            className="bg-white rounded-2xl p-5 border border-[#D9E2EC] shadow-xs space-y-1 cursor-pointer hover:border-amber-400 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748B]">Chứng từ nháp</span>
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <AlertCircle className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xl font-bold text-[#1F2937] tracking-tight">
              {metrics.currentMonthDraftCount} <span className="text-xs font-normal text-[#64748B]">chờ duyệt</span>
            </p>
            <p className="text-[11px] text-amber-700 font-medium">
              {metrics.currentMonthDraftCount > 0 ? 'Cần kiểm tra lại' : 'Không có chứng từ tồn đọng'}
            </p>
          </div>
        </div>
      </div>

      {/* ACTIONABLE NEXT STEPS */}
      <div className="bg-white rounded-2xl border border-[#D9E2EC] p-6 sm:p-7 shadow-xs space-y-4">
        <h2 className="text-sm font-bold text-[#1F2937] uppercase tracking-wider">
          Việc cần làm tiếp theo
        </h2>

        {entries.length === 0 ? (
          /* HONEST EMPTY STATE */
          <div className="p-6 bg-[#F4F7FA] rounded-xl border border-[#D9E2EC] text-center space-y-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0B5AA7] flex items-center justify-center mx-auto">
              <FileText className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="text-base font-bold text-[#083B66]">Chưa có chứng từ nào trong sổ</h3>
              <p className="text-xs text-[#64748B]">
                Bắt đầu bằng cách tải lên ảnh chụp hóa đơn điện tử, phiếu chi hoặc sao kê ngân hàng. Trợ lý AI sẽ tự động trích xuất các trường dữ liệu để bạn kiểm tra.
              </p>
            </div>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={onStartNewWorkflow}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0B5AA7] hover:bg-[#083B66] transition-all flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Tải chứng từ đầu tiên</span>
              </button>
              <button
                onClick={() => onNavigate('ledger')}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-[#0B5AA7] bg-white border border-[#D9E2EC] hover:bg-slate-50 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Nhập tay giao dịch vào Sổ</span>
              </button>
            </div>
          </div>
        ) : (
          /* ACTIVE USER WORKFLOW */
          <div className="space-y-3">
            {metrics.draftEntries > 0 && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <h4 className="text-sm font-bold text-amber-900">
                      Có {metrics.draftEntries} chứng từ nháp cần kiểm tra và xác nhận
                    </h4>
                    <p className="text-xs text-amber-700">
                      Vui lòng đối chiếu thông tin số tiền và hình thức thanh toán trước khi chính thức ghi vào Sổ kế toán.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => onNavigate('ledger')}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 transition-colors shrink-0 cursor-pointer"
                >
                  Kiểm tra ngay
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <button
                onClick={onStartNewWorkflow}
                className="p-4 rounded-xl border border-[#D9E2EC] hover:border-[#0B5AA7] hover:bg-blue-50/40 text-left transition-all flex items-start gap-3 cursor-pointer group"
              >
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#0B5AA7] flex items-center justify-center shrink-0 group-hover:bg-[#0B5AA7] group-hover:text-white transition-colors">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[#1F2937]">Tải thêm chứng từ</h4>
                  <p className="text-xs text-[#64748B]">Trích xuất hóa đơn, phiếu thu, phiếu chi mới qua AI</p>
                </div>
              </button>

              <button
                onClick={() => onNavigate('ledger')}
                className="p-4 rounded-xl border border-[#D9E2EC] hover:border-[#0B5AA7] hover:bg-blue-50/40 text-left transition-all flex items-start gap-3 cursor-pointer group"
              >
                <div className="w-9 h-9 rounded-lg bg-teal-50 text-[#0F8B8D] flex items-center justify-center shrink-0 group-hover:bg-[#0F8B8D] group-hover:text-white transition-colors">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[#1F2937]">Xem Sổ & Xuất Excel S2a-HKD</h4>
                  <p className="text-xs text-[#64748B]">Xem toàn bộ sổ chi tiết và tải tệp .xlsx sẵn sàng nộp thuế</p>
                </div>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* STATUTORY DISCLAIMER */}
      <p className="text-xs text-[#64748B] italic text-center">
        “Thông tin dùng để hỗ trợ tham khảo, cần đối chiếu nguồn chính thức trước khi thực hiện.”
      </p>
    </div>
  );
};
