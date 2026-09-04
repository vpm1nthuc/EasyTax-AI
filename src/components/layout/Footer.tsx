import React from 'react';
import { NavigationTab } from '../../types';

interface FooterProps {
  onTabChange: (tab: NavigationTab) => void;
}

export const Footer: React.FC<FooterProps> = ({ onTabChange }) => {
  return (
    <footer className="bg-slate-900 text-slate-300 py-8 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 text-center text-sm space-y-4">
        <p className="font-semibold text-white">KêDễ AI - Trợ lý Kế toán & Thuế thông minh cho Hộ Kinh Doanh Việt Nam.</p>
        <p className="text-xs">Sản phẩm tham gia Hackathon Business Utility. <button onClick={() => onTabChange('regulations')} className="text-teal-400 hover:underline">Xem lưu ý pháp lý.</button></p>
      </div>
    </footer>
  );
};
