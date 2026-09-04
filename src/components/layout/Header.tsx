import React, { useState, useEffect } from 'react';
import { NavigationTab, BusinessProfile } from '../../types';
import { 
  BookOpen, 
  FileText, 
  LayoutDashboard, 
  ShieldCheck, 
  PieChart, 
  RotateCcw, 
  Package, 
  Building2, 
  LogIn, 
  LogOut, 
  User as UserIcon,
  Edit3,
  CheckCircle2
} from 'lucide-react';
import { 
  loginWithGoogle, 
  logoutUser, 
  subscribeAuth, 
  getCurrentUser,
  isFirebaseConfigured,
  getFirebaseErrorMessage
} from '../../lib/firebase';
import { User } from 'firebase/auth';

interface HeaderProps {
  activeTab: NavigationTab;
  onTabChange: (tab: NavigationTab) => void;
  profile: BusinessProfile;
  entryCount: number;
  onResetDemo: () => void;
  onUpdateProfile: (p: BusinessProfile) => void;
  onShowToast: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  profile,
  entryCount,
  onResetDemo,
  onUpdateProfile,
  onShowToast,
}) => {
  const [currentUser, setCurrentUser] = useState<User | null>(getCurrentUser());
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [editProfileData, setEditProfileData] = useState<BusinessProfile>({ ...profile });

  useEffect(() => {
    const unsubscribe = subscribeAuth((user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    setEditProfileData({ ...profile });
  }, [profile]);

  const tabs = [
    { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
    { id: 'workflow', label: 'Xử lý Chứng từ', icon: FileText },
    { id: 'ledger', label: 'Sổ S2a-HKD', icon: BookOpen },
    { id: 'inventory', label: 'Kho & Định mức', icon: Package },
    { id: 'regulations', label: 'Tra cứu Luật', icon: ShieldCheck },
    { id: 'impact', label: 'Tác động', icon: PieChart },
  ];

  const handleGoogleLogin = async () => {
    try {
      const user = await loginWithGoogle();
      onShowToast('success', 'Đăng nhập thành công', `Chào mừng ${user.displayName || user.email}!`);
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        // Người dùng chủ động đóng popup hoặc hủy đăng nhập
        onShowToast('info', 'Đăng nhập', 'Cửa sổ đăng nhập đã được đóng.');
        return;
      }
      console.warn('Google sign-in error:', err);
      const friendlyMsg = getFirebaseErrorMessage(err);
      onShowToast('warning', 'Đăng nhập', friendlyMsg);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
      onShowToast('info', 'Đã đăng xuất', 'Bạn đang ở chế độ xem thử (Demo).');
    } catch (err: any) {
      console.warn('Sign-out error:', err);
    }
  };

  const handleSaveProfile = () => {
    if (!editProfileData.name?.trim()) {
      onShowToast('warning', 'Thiếu thông tin', 'Vui lòng nhập tên hộ kinh doanh.');
      return;
    }
    onUpdateProfile(editProfileData);
    setShowProfileModal(false);
    onShowToast('success', 'Hồ sơ đã cập nhật', `Thông tin ${editProfileData.name} đã được lưu.`);
  };

  return (
    <header className="bg-white border-b border-[#D9E2EC] sticky top-0 z-40 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between py-3.5 gap-3">
          {/* Brand & Business Info */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0B5AA7] flex items-center justify-center text-white font-bold text-xl shadow-xs shrink-0">
                K
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold text-[#083B66] tracking-tight">KêDễ AI</h1>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#0F8B8D]/10 text-[#0F8B8D]">
                    Thông tư 88/2021/TT-BTC
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <p className="text-xs font-medium text-[#1F2937] max-w-[200px] sm:max-w-[320px] truncate">
                    {profile.name}
                  </p>
                  <span className="text-xs text-[#64748B]">• MST: {profile.taxCode || 'Chưa cập nhật'}</span>
                  <button
                    onClick={() => setShowProfileModal(true)}
                    className="text-[#0B5AA7] hover:underline p-0.5 ml-0.5 cursor-pointer"
                    title="Chỉnh sửa thông tin hộ kinh doanh"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Mobile Auth Button */}
            <div className="lg:hidden flex items-center gap-2">
              {currentUser ? (
                <button
                  onClick={handleLogout}
                  className="p-1.5 rounded-lg border border-[#D9E2EC] text-[#64748B] hover:text-red-600 text-xs"
                  title="Đăng xuất"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              ) : (
                <button
                  onClick={handleGoogleLogin}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B5AA7] text-white text-xs font-bold flex items-center gap-1"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Đăng nhập
                </button>
              )}
            </div>
          </div>

          {/* Navigation Tabs & Desktop Actions */}
          <div className="flex items-center justify-between lg:justify-end gap-2 overflow-x-auto pb-1 lg:pb-0 hide-scrollbar">
            <div className="flex items-center gap-1">
              {tabs.map((tab) => {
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
                    {tab.label}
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
            </div>

            {/* Desktop Auth & Reset Controls */}
            <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-[#D9E2EC]">
              {currentUser ? (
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
                    <p className="text-[11px] font-bold text-slate-800 leading-tight max-w-[120px] truncate">
                      {currentUser.displayName || currentUser.email}
                    </p>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="text-[#64748B] hover:text-red-600 transition-colors p-1 cursor-pointer"
                    title="Đăng xuất"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                    Bản Demo
                  </span>
                  <button
                    onClick={handleGoogleLogin}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B5AA7] hover:bg-[#083B66] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Đăng nhập Google
                  </button>
                </div>
              )}

              <button
                onClick={onResetDemo}
                title="Đặt lại dữ liệu mẫu"
                className="p-2 rounded-xl text-[#64748B] hover:bg-[#F4F7FA] hover:text-[#1F2937] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* EDIT PROFILE MODAL */}
      {showProfileModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#0B5AA7]" />
                <h3 className="font-bold text-slate-900 text-base">Hồ Sơ Hộ Kinh Doanh</h3>
              </div>
              <button
                onClick={() => setShowProfileModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-slate-700 uppercase">
                  Tên Hộ Kinh Doanh <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: Hộ kinh doanh Trà & Thảo Mộc Phúc An"
                  value={editProfileData.name || ''}
                  onChange={(e) => setEditProfileData({ ...editProfileData, name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 uppercase">
                  Mã Số Thuế (10 hoặc 14 số) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: 0108923849"
                  value={editProfileData.taxCode || ''}
                  onChange={(e) => setEditProfileData({ ...editProfileData, taxCode: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 uppercase">Ngành Nghề Kinh Doanh Chính</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Bán lẻ chè, trà thảo mộc, đồ uống"
                  value={editProfileData.industry || ''}
                  onChange={(e) => setEditProfileData({ ...editProfileData, industry: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 uppercase">Địa Chỉ Trụ Sở Kinh Doanh</label>
                <input
                  type="text"
                  placeholder="Quận/Huyện, Tỉnh/Thành phố"
                  value={editProfileData.province || ''}
                  onChange={(e) => setEditProfileData({ ...editProfileData, province: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => setShowProfileModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Hủy
              </button>
              <button
                onClick={handleSaveProfile}
                className="px-5 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
              >
                Lưu hồ sơ
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
