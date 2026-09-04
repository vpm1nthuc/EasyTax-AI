import React, { useState, useEffect } from 'react';
import {
  NavigationTab,
  BusinessProfile,
  BookEntry,
  InventoryItem,
  InventoryMove,
  ComboRecipe,
} from './types';
import { dataService } from './services/dataService';
import { 
  subscribeAuth, 
  loginWithGoogle, 
  logoutUser, 
  getFirebaseErrorMessage 
} from './lib/firebase';
import { User } from 'firebase/auth';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { PublicHomePage } from './components/public/PublicHomePage';
import { FeedbackPage } from './components/feedback/FeedbackPage';
import { OnboardingWizard } from './components/onboarding/OnboardingWizard';
import { OverviewTab } from './components/dashboard/OverviewTab';
import { DocumentWorkflow } from './components/wizard/DocumentWorkflow';
import { LedgerBookTab } from './components/ledger/LedgerBookTab';
import { InventoryTab } from './components/inventory/InventoryTab';
import { RegulationsTab } from './components/regulations/RegulationsTab';
import { ToastContainer, ToastMessage } from './components/common/Toast';
import { isProfileComplete } from './utils/validation';
import { Loader2 } from 'lucide-react';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);

  const [activeTab, setActiveTab] = useState<NavigationTab>('home');
  const [entries, setEntries] = useState<BookEntry[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryMoves, setInventoryMoves] = useState<InventoryMove[]>([]);
  const [combos, setCombos] = useState<ComboRecipe[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Toast helper
  const showToast = (type: 'success' | 'warning' | 'info', title: string, message: string) => {
    const newToast: ToastMessage = {
      id: `toast_${Date.now()}_${Math.random()}`,
      type,
      title,
      message,
    };
    setToasts((prev) => [...prev, newToast]);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Auto-dismiss toast
  useEffect(() => {
    if (toasts.length > 0) {
      const timer = setTimeout(() => {
        setToasts((prev) => prev.slice(1));
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [toasts]);

  // Handle Google Login
  const handleLogin = async () => {
    setIsLoggingIn(true);
    try {
      const user = await loginWithGoogle();
      showToast('success', 'Đăng nhập thành công', `Chào mừng ${user.displayName || user.email}!`);
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        showToast('info', 'Đăng nhập', 'Cửa sổ đăng nhập đã được đóng.');
      } else {
        console.warn('Google sign-in error:', err);
        const friendlyMsg = getFirebaseErrorMessage(err);
        showToast('warning', 'Đăng nhập', friendlyMsg);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Handle Logout
  const handleLogout = async () => {
    try {
      await logoutUser();
      dataService.setAuthUser(null);
      setCurrentUser(null);
      setProfile(null);
      setEntries([]);
      setInventoryItems([]);
      setInventoryMoves([]);
      setCombos([]);
      setActiveTab('home');
      showToast('info', 'Đã đăng xuất', 'Bạn đã rời khỏi phiên làm việc.');
    } catch (err: any) {
      console.warn('Sign-out error:', err);
    }
  };

  // Auth & Profile Lifecycle Listener
  useEffect(() => {
    let unsubscribeEntries: (() => void) | null = null;

    const unsubscribeAuth = subscribeAuth(async (user) => {
      setIsAuthLoading(false);
      setCurrentUser(user);

      if (user) {
        dataService.setAuthUser(user.uid);
        setIsProfileLoading(true);

        try {
          const loadedProfile = await dataService.loadProfile();
          setProfile(loadedProfile);

          if (loadedProfile && isProfileComplete(loadedProfile)) {
            // Load inventory and combos
            const [inv, moves, cmb] = await Promise.all([
              dataService.loadInventory(),
              dataService.loadInventoryMoves(),
              dataService.loadCombos(),
            ]);
            setInventoryItems(inv);
            setInventoryMoves(moves);
            setCombos(cmb);

            // Subscribe to entries
            unsubscribeEntries = dataService.subscribeBookEntries((loadedEntries) => {
              setEntries(loadedEntries);
            });

            // Set tab to overview if coming from public home
            setActiveTab((prev) => (prev === 'home' ? 'overview' : prev));
          } else {
            // Needs onboarding
            setEntries([]);
            setInventoryItems([]);
            setInventoryMoves([]);
            setCombos([]);
          }
        } catch (err) {
          console.error('Error initializing user workspace:', err);
          setProfile(null);
        } finally {
          setIsProfileLoading(false);
        }
      } else {
        // Logged out
        dataService.setAuthUser(null);
        if (unsubscribeEntries) {
          unsubscribeEntries();
          unsubscribeEntries = null;
        }
        setProfile(null);
        setEntries([]);
        setInventoryItems([]);
        setInventoryMoves([]);
        setCombos([]);
        setActiveTab((prev) => (prev === 'feedback' ? 'feedback' : 'home'));
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeEntries) {
        unsubscribeEntries();
      }
      dataService.unsubscribeAll();
    };
  }, []);

  // Completion of Onboarding Wizard
  const handleOnboardingSuccess = async (savedProfile: BusinessProfile) => {
    setProfile(savedProfile);
    setIsProfileLoading(true);

    try {
      const [inv, moves, cmb] = await Promise.all([
        dataService.loadInventory(),
        dataService.loadInventoryMoves(),
        dataService.loadCombos(),
      ]);
      setInventoryItems(inv);
      setInventoryMoves(moves);
      setCombos(cmb);

      dataService.subscribeBookEntries((loadedEntries) => {
        setEntries(loadedEntries);
      });

      setActiveTab('overview');
    } catch (err) {
      console.error('Error activating workspace:', err);
    } finally {
      setIsProfileLoading(false);
    }
  };

  // Completion of Profile Editing
  const handleProfileUpdated = (updated: BusinessProfile) => {
    setProfile(updated);
    setShowEditProfileModal(false);
  };

  // Adding entry from workflow
  const handleEntryAdded = (newEntry: BookEntry) => {
    setEntries((prev) => {
      const exists = prev.some((e) => e.id === newEntry.id);
      return exists ? prev.map((e) => (e.id === newEntry.id ? newEntry : e)) : [newEntry, ...prev];
    });
  };

  // Deleting entry
  const handleDeleteEntry = async (id: string) => {
    try {
      await dataService.deleteBookEntry(id);
      setEntries((prev) => prev.filter((e) => e.id !== id));
      showToast('success', 'Đã xóa chứng từ', 'Dòng giao dịch đã được gỡ khỏi Sổ Mẫu S2a-HKD.');
    } catch (err: any) {
      showToast('warning', 'Lỗi xóa chứng từ', err.message || 'Không thể xóa chứng từ.');
    }
  };

  // Navigation tab switcher with auth guard
  const handleTabChange = (tab: NavigationTab) => {
    if (!currentUser && tab !== 'home' && tab !== 'feedback') {
      setActiveTab('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Full page initial loading state
  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl border border-[#D9E2EC] shadow-sm text-center max-w-sm w-full space-y-4">
          <Loader2 className="w-10 h-10 text-[#0B5AA7] animate-spin mx-auto" />
          <div>
            <h2 className="text-base font-bold text-[#083B66]">KêDễ AI</h2>
            <p className="text-xs text-[#64748B] mt-1">Đang kết nối hệ thống kế toán...</p>
          </div>
        </div>
      </div>
    );
  }

  const isSignedIn = Boolean(currentUser);
  const isProfileReady = isSignedIn && profile && isProfileComplete(profile);

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#1F2937] flex flex-col selection:bg-[#0B5AA7] selection:text-white">
      {/* HEADER BAR */}
      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        currentUser={currentUser}
        profile={profile}
        entryCount={entries.length}
        onLogin={handleLogin}
        onLogout={handleLogout}
        onOpenProfileModal={() => setShowEditProfileModal(true)}
      />

      {/* MAIN CONTENT ROUTING */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {!isSignedIn ? (
          /* PUBLIC AREA (SIGNED OUT) */
          activeTab === 'feedback' ? (
            <FeedbackPage
              currentUser={null}
              onLogin={handleLogin}
              onShowToast={showToast}
            />
          ) : (
            <PublicHomePage
              onLogin={handleLogin}
              onNavigate={handleTabChange}
              isLoggingIn={isLoggingIn}
            />
          )
        ) : isProfileLoading ? (
          /* PROFILE LOADING STATE */
          <div className="py-20 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-[#0B5AA7] animate-spin mx-auto" />
            <p className="text-sm font-semibold text-[#083B66]">Đang tải hồ sơ hộ kinh doanh...</p>
          </div>
        ) : !isProfileReady ? (
          /* MANDATORY ONBOARDING WIZARD FOR NEW USERS */
          <div className="py-2 sm:py-6">
            <OnboardingWizard
              initialProfile={profile}
              isEditMode={false}
              onSaveSuccess={handleOnboardingSuccess}
              onShowToast={showToast}
            />
          </div>
        ) : (
          /* AUTHENTICATED WORKSPACE */
          <>
            {activeTab === 'overview' && (
              <OverviewTab
                profile={profile}
                entries={entries}
                onNavigate={handleTabChange}
                onStartNewWorkflow={() => handleTabChange('workflow')}
                onEditProfile={() => setShowEditProfileModal(true)}
              />
            )}

            {activeTab === 'workflow' && (
              <DocumentWorkflow
                currentProfile={profile}
                onUpdateProfile={handleProfileUpdated}
                onEntryAdded={handleEntryAdded}
                onNavigate={handleTabChange}
                onShowToast={showToast}
                combos={combos}
                inventoryItems={inventoryItems}
              />
            )}

            {activeTab === 'ledger' && (
              <LedgerBookTab
                entries={entries}
                profile={profile}
                onNavigate={handleTabChange}
                onShowToast={showToast}
                onDeleteEntry={handleDeleteEntry}
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryTab
                inventoryItems={inventoryItems}
                moves={inventoryMoves}
                combos={combos}
                onItemsChange={setInventoryItems}
                onMovesChange={setInventoryMoves}
                onCombosChange={setCombos}
                onShowToast={showToast}
              />
            )}

            {activeTab === 'regulations' && <RegulationsTab />}

            {activeTab === 'feedback' && (
              <FeedbackPage
                currentUser={currentUser}
                onShowToast={showToast}
              />
            )}
          </>
        )}
      </main>

      {/* EDIT PROFILE MODAL */}
      {showEditProfileModal && profile && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn overflow-y-auto">
          <div className="max-w-3xl w-full my-8">
            <OnboardingWizard
              initialProfile={profile}
              isEditMode={true}
              onSaveSuccess={handleProfileUpdated}
              onCancel={() => setShowEditProfileModal(false)}
              onShowToast={showToast}
            />
          </div>
        </div>
      )}

      {/* FOOTER */}
      <Footer onTabChange={handleTabChange} isSignedIn={isSignedIn} />

      {/* TOAST CONTAINER */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
