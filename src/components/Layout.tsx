import React, { useState } from 'react';
import { LayoutDashboard, FileText, BookOpen, Scale, TrendingUp, Menu, X, ShieldCheck } from 'lucide-react';
import { useAppContext } from '../context/AppContext';

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const { activeTab, setActiveTab, storageMode, user, profile, setShowProfileModal } = useAppContext();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    const navItems = [
      { id: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard },
      { id: 'processor', label: 'Xử lý chứng từ', icon: FileText },
      { id: 'book', label: 'Sổ kế toán (Mẫu S1)', icon: BookOpen },
      { id: 'inventory', label: 'Sổ vật liệu, dụng cụ', icon: FileText },
      { id: 'regulations', label: 'Quy định pháp luật', icon: Scale },
      { id: 'impact', label: 'Tác động & Đánh giá', icon: TrendingUp },
    ];

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex flex-col md:flex-row font-sans text-[#1F2937]">
      {/* Mobile Header */}
      <header className="md:hidden bg-[#083B66] text-white p-4 flex justify-between items-center shadow-sm z-20 relative border-b border-[#0B5AA7]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-[#0F8B8D] rounded-lg flex items-center justify-center font-bold text-white shadow-sm">
            K
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight">KêDễ AI</span>
            <span className="block text-[10px] text-teal-200">Kế toán Hộ kinh doanh</span>
          </div>
        </div>
        <button 
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)} 
          className="p-2 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors"
          aria-label="Menu"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Sidebar Navigation */}
      <nav className={`
        fixed inset-y-0 left-0 transform ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}
        md:relative md:translate-x-0 z-30 w-64 bg-[#083B66] flex flex-col border-r border-[#0B5AA7]/30 shrink-0 transition-transform duration-300 ease-in-out
      `}>
        {/* Brand */}
        <div className="hidden md:flex p-6 items-center gap-3 border-b border-[#0B5AA7]/40">
          <div className="w-9 h-9 bg-[#0F8B8D] rounded-xl flex items-center justify-center font-bold text-white shadow-sm">
            K
          </div>
          <div>
            <span className="text-xl font-bold text-white tracking-tight">KêDễ AI</span>
            <p className="text-[11px] text-teal-200 font-medium">Hỗ trợ Kế toán & Thuế HKD</p>
          </div>
        </div>

        {/* Nav Items */}
        <div className="mt-4 flex-1 space-y-1 px-3 overflow-y-auto">
          <ul className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <li key={item.id}>
                  <button
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`
                      w-full flex items-center gap-3 px-3.5 py-3 rounded-xl font-semibold text-sm transition-all
                      ${isActive 
                        ? 'bg-[#0B5AA7] text-white shadow-sm border border-blue-400/30' 
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'}
                    `}
                  >
                    <Icon className={`w-5 h-5 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Business Profile Footer */}
        <div className="p-4 bg-[#052744] m-4 rounded-xl border border-[#0B5AA7]/30">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-teal-300 font-bold mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Hộ Kinh Doanh</span>
          </div>
          <p className="text-sm text-white font-bold truncate">{profile?.name || (storageMode === 'local' ? 'Hoa Lan (Demo)' : 'Chưa cập nhật hồ sơ')}</p>
          <p className="text-xs text-slate-300 mt-0.5 mb-2">MST: {profile?.taxCode || (storageMode === 'local' ? '8312345678' : '---')}</p>
          
          <button onClick={() => setShowProfileModal(true)} className="text-[11px] font-bold text-[#0F8B8D] hover:text-teal-300 transition-colors mb-3">
            Chỉnh sửa hồ sơ
          </button>
          
          <div className={`text-[10px] font-medium py-1 px-2 rounded w-fit mb-3 ${
            storageMode === 'firestore' 
              ? 'bg-teal-900/50 text-teal-200 border border-teal-700/50' 
              : 'bg-amber-900/50 text-amber-200 border border-amber-700/50'
          }`}>
            Lưu trữ: {storageMode === 'firestore' ? 'Máy chủ (Cloud)' : 'Cục bộ (Demo)'}
          </div>

          {user && (
            <div className="pt-3 border-t border-[#0B5AA7]/30 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                {user?.photoURL ? (
                  <img src={user?.photoURL || ''} alt="Avatar" className="w-6 h-6 rounded-full" />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-[#0F8B8D] flex items-center justify-center text-white text-xs">
                    {user?.displayName?.[0] || 'U'}
                  </div>
                )}
                <div className="flex-1 overflow-hidden">
                  <p className="text-xs text-white truncate">{user?.displayName || 'Người dùng'}</p>
                </div>
              </div>
              <button 
                onClick={() => {
                  import('../lib/firebase').then(m => m.logout());
                }}
                className="text-xs text-slate-400 hover:text-white text-left"
              >
                Đăng xuất
              </button>
            </div>
          )}
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        <div className="flex-1 p-6 md:p-8 overflow-y-auto">
          <div className="w-full max-w-6xl mx-auto">
            {children}
          </div>
        </div>
      </main>
      
      {/* Mobile Menu Overlay */}
      {mobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/60 z-20 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
    </div>
  );
}
