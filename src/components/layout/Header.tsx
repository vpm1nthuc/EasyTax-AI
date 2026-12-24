import React from 'react';
import { NavigationTab, BusinessProfile } from '../../types';
import { 
  BookOpen, 
  FileText, 
  LayoutDashboard, 
  ShieldCheck, 
  Package, 
  Store, 
  LogIn, 
  LogOut, 
  MessageSquare,
  MessagesSquare,
  Home,
  Edit3
} from 'lucide-react';
import { User } from 'firebase/auth';

interface HeaderProps {
  activeTab: NavigationTab;
  onTabChange: (tab: NavigationTab) => void;
  currentUser: User | null;
  isLocal: boolean;
  hasAssistant: boolean;
  profile: BusinessProfile | null;
  entryCount: number;
  /** Không có khi bản này chạy không kèm máy chủ đăng nhập. */
  onLogin?: () => void;
  onLogout: () => void;
  onOpenProfileModal?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  currentUser,
  isLocal,
  hasAssistant,
  profile,
  entryCount,
  onLogin,
  onLogout,
  onOpenProfileModal,
}) => {
  const isSignedIn = Boolean(currentUser);
  const displayName = profile?.businessName || profile?.name;

  const isWorkspaceOpen = isSignedIn || isLocal;

  const publicTabs = [
    { id: 'home', label: 'Trang chủ', icon: Home },
    { id: 'regulations', label: 'Tra cứu quy định', icon: ShieldCheck },
  ];

  // Tabs for Authenticated Users with Completed Onboarding
  const authenticatedTabs = [
    { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
    { id: 'workflow', label: 'Xử lý Chứng từ', icon: FileText },
    { id: 'ledger', label: 'Sổ kế toán', icon: BookOpen },
    { id: 'inventory', label: 'Kho & Định mức', icon: Package },
    { id: 'regulations', label: 'Quy định', icon: ShieldCheck },
    ...(hasAssistant ? [{ id: 'assistant', label: 'Hỏi đáp', icon: MessagesSquare }] : []),
    ...(isSignedIn ? [{ id: 'feedback', label: 'Góp ý', icon: MessageSquare }] : []),
  ];

  const currentTabs = isWorkspaceOpen && profile ? authenticatedTabs : publicTabs;

  return (
    <header className="bg-white border-b border-[#D9E2EC] sticky top-0 z-40 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between py-3.5 gap-3">
          {/* BRAND & BUSINESS INFO */}
          <div className="flex items-center justify-between gap-2">
            <div 
              onClick={() => onTabChange(isWorkspaceOpen && profile ? 'overview' : 'home')}
              className="flex items-center gap-3 cursor-pointer select-none"
            >
              <div className="w-10 h-10 rounded-xl bg-[#0B5AA7] flex items-center justify-center text-white font-bold text-xl shadow-xs shrink-0">
                L
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold text-[#083B66] tracking-tight">
                    Ledgerstead
                  </h1>
                  <span className="hidden sm:inline lg:hidden xl:inline text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#0F8B8D]/10 text-[#0F8B8D] whitespace-nowrap">
                    Thông tư 152/2025
                  </span>
                </div>

                {isWorkspaceOpen && profile ? (
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <p className="text-xs font-medium text-[#1F2937] max-w-[150px] sm:max-w-[320px] lg:max-w-[120px] xl:max-w-[200px] truncate">
                      {displayName}
                    </p>
                    <span className="hidden sm:inline text-xs text-[#64748B] whitespace-nowrap">• MST: {profile.taxCode}</span>
                    {onOpenProfileModal && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenProfileModal();
                        }}
                        className="text-[#0B5AA7] hover:text-[#083B66] p-0.5 ml-0.5 cursor-pointer"
                        title="Chỉnh sửa thông tin hộ kinh doanh"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Kế toán & Thuế Hộ Kinh Doanh Việt Nam
                  </p>
                )}
              </div>
            </div>

            {/* MOBILE AUTH ACTION */}
            <div className="lg:hidden flex items-center gap-2">
              {isSignedIn ? (
                <button
                  onClick={onLogout}
                  className="p-2 rounded-xl border border-[#D9E2EC] text-[#64748B] hover:text-[#C0392B] text-xs cursor-pointer"
                  title="Đăng xuất"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              ) : onLogin && (
                <button
                  onClick={onLogin}
                  className="px-3 py-1.5 rounded-xl bg-[#0B5AA7] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Đăng nhập</span>
                </button>
              )}
            </div>
          </div>

          {/* NAVIGATION TABS & DESKTOP AUTH */}
          <div className="flex items-center justify-between lg:justify-end gap-2 min-w-0 overflow-x-auto pb-1 lg:pb-0 hide-scrollbar">
            <nav className="flex items-center gap-1" aria-label="Điều hướng chính">
              {currentTabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => onTabChange(tab.id as NavigationTab)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#0B5AA7] text-white shadow-xs'
                        : 'text-[#1F2937] hover:bg-[#F4F7FA]'
                    }`}
                  >
                    <tab.icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                    {tab.id === 'ledger' && entryCount > 0 && (
                      <span
                        className={`ml-1 text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                          isActive ? 'bg-white text-[#0B5AA7]' : 'bg-[#0F8B8D] text-white'
                        }`}
                      >
                        {entryCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* DESKTOP USER PROFILE & AUTH */}
            <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-[#D9E2EC]">
              {isSignedIn && currentUser ? (
                <div className="flex items-center gap-2 bg-[#F4F7FA] pl-2 pr-3 py-1 rounded-xl border border-[#D9E2EC]">
                  {currentUser.photoURL ? (
                    <img
                      src={currentUser.photoURL}
                      alt={currentUser.displayName || ''}
                      className="w-6 h-6 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-[#0B5AA7] text-white flex items-center justify-center text-[10px] font-bold">
                      {currentUser.displayName ? currentUser.displayName[0].toUpperCase() : 'U'}
                    </div>
                  )}
                  <div className="text-left">
                    <p className="text-[11px] font-bold text-[#1F2937] leading-tight max-w-[130px] truncate">
                      {currentUser.displayName || currentUser.email}
                    </p>
                  </div>
                  <button
                    onClick={onLogout}
                    className="text-[#64748B] hover:text-[#C0392B] transition-colors p-1 cursor-pointer ml-1"
                    title="Đăng xuất"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : onLogin && (
                <button
                  onClick={onLogin}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl whitespace-nowrap bg-[#0B5AA7] hover:bg-[#083B66] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Đăng nhập<span className="hidden xl:inline"> Google</span></span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
