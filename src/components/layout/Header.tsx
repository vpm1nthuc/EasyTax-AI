import React from 'react';
import { NavigationTab, BusinessProfile } from '../../types';
import { BookOpen, FileText, LayoutDashboard, ShieldCheck, PieChart, Info, RotateCcw } from 'lucide-react';

interface HeaderProps {
  activeTab: NavigationTab;
  onTabChange: (tab: NavigationTab) => void;
  profile: BusinessProfile;
  entryCount: number;
  onResetDemo: () => void;
}

export const Header: React.FC<HeaderProps> = ({ activeTab, onTabChange, profile, entryCount, onResetDemo }) => {
  const tabs = [
    { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
    { id: 'workflow', label: 'Xử lý Chứng từ', icon: FileText },
    { id: 'ledger', label: 'Sổ S2a-HKD', icon: BookOpen },
    { id: 'regulations', label: 'Tra cứu Luật', icon: ShieldCheck },
    { id: 'impact', label: 'Tác động', icon: PieChart },
  ];

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between py-4 gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center text-white font-bold text-xl shadow-sm">
              K
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">KêDễ AI</h1>
              <p className="text-xs font-medium text-slate-500">{profile.name} - MST: {profile.taxCode}</p>
            </div>
          </div>
          
          <div className="flex items-center gap-2 overflow-x-auto pb-2 md:pb-0 hide-scrollbar">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id as NavigationTab)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${activeTab === tab.id ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
                {tab.id === 'ledger' && entryCount > 0 && (
                  <span className="ml-1 bg-teal-500 text-white text-[10px] px-1.5 py-0.5 rounded-full">
                    {entryCount}
                  </span>
                )}
              </button>
            ))}
            <button
              onClick={onResetDemo}
              title="Khôi phục dữ liệu mẫu"
              className="ml-2 p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
