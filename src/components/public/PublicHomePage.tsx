import React from 'react';
import { 
  Building2, 
  FileSpreadsheet, 
  ShieldCheck, 
  CheckCircle2, 
  ArrowRight, 
  Sparkles,
  Lock,
  MessageSquare,
  FileText
} from 'lucide-react';
import { NavigationTab } from '../../types';

interface PublicHomePageProps {
  onLogin: () => void;
  onNavigate: (tab: NavigationTab) => void;
  isLoggingIn?: boolean;
}

export const PublicHomePage: React.FC<PublicHomePageProps> = ({
  onLogin,
  onNavigate,
  isLoggingIn = false,
}) => {
  return (
    <div className="space-y-12 py-6 sm:py-10 max-w-5xl mx-auto">
      {/* HERO SECTION */}
      <section className="text-center space-y-6 px-4">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-[#0B5AA7] text-xs font-bold uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5 text-[#0F8B8D]" />
          <span>KêDễ AI • Kế toán & Thuế Hộ Kinh Doanh Việt Nam</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-extrabold text-[#083B66] tracking-tight leading-tight max-w-3xl mx-auto">
          Đơn giản hóa việc lập Sổ kế toán và Kê khai thuế cho Hộ kinh doanh
        </h1>

        <p className="text-base sm:text-lg text-[#64748B] max-w-2xl mx-auto leading-relaxed">
          Tự động trích xuất hóa đơn, phiếu thu chi và sao kê ngân hàng vào Sổ chi tiết doanh thu - chi phí (Mẫu S2a-HKD) theo chuẩn Thông tư 88/2021/TT-BTC và Thông tư 152/2025/TT-BTC.
        </p>

        {/* PRIMARY CALL TO ACTION */}
        <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
          <button
            onClick={onLogin}
            disabled={isLoggingIn}
            className="w-full sm:w-auto px-8 py-4 rounded-xl text-base font-bold text-white bg-[#0B5AA7] hover:bg-[#083B66] transition-all shadow-sm flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>{isLoggingIn ? 'Đang kết nối Google...' : 'Đăng nhập với Google để bắt đầu'}</span>
          </button>

          <button
            onClick={() => onNavigate('feedback')}
            className="w-full sm:w-auto px-6 py-4 rounded-xl text-sm font-semibold text-[#0B5AA7] bg-white border border-[#D9E2EC] hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Xem đánh giá cộng đồng</span>
          </button>
        </div>

        {/* PRIVACY BADGE */}
        <div className="pt-2 flex items-center justify-center gap-2 text-xs text-[#64748B]">
          <Lock className="w-3.5 h-3.5 text-[#16875B]" />
          <span>Bảo mật dữ liệu riêng tư trên tài khoản của bạn. Không chia sẻ bên thứ ba.</span>
        </div>
      </section>

      {/* THREE PILLARS OF CRAFTSMANSHIP */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 px-4">
        {/* PILLAR 1 */}
        <div className="p-6 bg-white rounded-2xl border border-[#D9E2EC] shadow-xs space-y-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0B5AA7] flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-[#083B66] text-base">
            Tự động trích xuất chứng từ
          </h3>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Hỗ trợ hình ảnh, tệp PDF hóa đơn điện tử, phiếu thu chi và sao kê ngân hàng. Trích xuất chính xác ngày tháng, số tiền, nội dung diễn giải và đối tác.
          </p>
        </div>

        {/* PILLAR 2 */}
        <div className="p-6 bg-white rounded-2xl border border-[#D9E2EC] shadow-xs space-y-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-[#0F8B8D] flex items-center justify-center">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-[#083B66] text-base">
            Chuẩn Mẫu S2a-HKD Bộ Tài chính
          </h3>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Dữ liệu được hạch toán minh bạch vào Sổ chi tiết doanh thu - chi phí. Xuất tệp Excel .XLSX đầy đủ tiêu đề, mã số thuế và công thức tính toán sẵn sàng nộp thuế.
          </p>
        </div>

        {/* PILLAR 3 */}
        <div className="p-6 bg-white rounded-2xl border border-[#D9E2EC] shadow-xs space-y-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#16875B] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-[#083B66] text-base">
            Bảo mật & Riêng tư tuyệt đối
          </h3>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Dữ liệu sổ sách và chứng từ được phân quyền độc lập theo từng tài khoản. KêDễ AI cam kết không thu thập CCCD, ngày sinh, hay tài khoản ngân hàng cá nhân.
          </p>
        </div>
      </section>

      {/* STATUTORY DISCLAIMER */}
      <section className="px-4 text-center">
        <p className="text-xs text-[#64748B] italic bg-[#F4F7FA] p-3 rounded-xl border border-[#D9E2EC] max-w-2xl mx-auto">
          “Thông tin dùng để hỗ trợ tham khảo, cần đối chiếu nguồn chính thức trước khi thực hiện.”
        </p>
      </section>
    </div>
  );
};
