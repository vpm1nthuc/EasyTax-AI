import React from 'react';
import { NavigationTab } from '../../types';
import { ShieldCheck, MessageSquare, BookOpen } from 'lucide-react';

interface FooterProps {
  onTabChange: (tab: NavigationTab) => void;
  isSignedIn?: boolean;
}

export const Footer: React.FC<FooterProps> = ({ onTabChange, isSignedIn = false }) => {
  return (
    <footer className="bg-[#083B66] text-blue-100/80 py-8 border-t border-[#0B5AA7]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 text-center text-xs space-y-3">
        <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-white">
          <span>KêDễ AI — Kế toán & Thuế Hộ Kinh Doanh Việt Nam</span>
          <span>•</span>
          <span>Mẫu S2a-HKD Thông tư 88/2021/TT-BTC</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
          {isSignedIn ? (
            <>
              <button
                onClick={() => onTabChange('regulations')}
                className="hover:text-white transition-colors cursor-pointer flex items-center gap-1 text-xs"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F8B8D]" />
                <span>Tra cứu quy định pháp lý</span>
              </button>
              <button
                onClick={() => onTabChange('feedback')}
                className="hover:text-white transition-colors cursor-pointer flex items-center gap-1 text-xs"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#0F8B8D]" />
                <span>Đánh giá & Góp ý</span>
              </button>
            </>
          ) : (
            <button
              onClick={() => onTabChange('feedback')}
              className="hover:text-white transition-colors cursor-pointer flex items-center gap-1 text-xs"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#0F8B8D]" />
              <span>Xem đánh giá cộng đồng</span>
            </button>
          )}
        </div>

        <p className="text-[11px] text-blue-200/70 italic max-w-xl mx-auto pt-2">
          “Thông tin dùng để hỗ trợ tham khảo, cần đối chiếu nguồn chính thức trước khi thực hiện.”
        </p>
      </div>
    </footer>
  );
};
