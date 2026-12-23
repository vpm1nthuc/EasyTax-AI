import React, { Suspense, lazy, useState, useEffect } from 'react';
import {
  NavigationTab,
  BusinessProfile,
  BookEntry,
  InventoryItem,
  InventoryMove,
  ComboRecipe,
} from './types';
import { dataService, LOCAL_USER_ID } from './services/dataService';
import { LocalWorkspace } from './services/localWorkspace';
import { buildSampleWorkspace } from './data/sampleWorkspace';
import { 
  subscribeAuth, 
  isFirebaseConfigured,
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
import { LedgerBookTab } from './components/ledger/LedgerBookTab';
import { InventoryTab } from './components/inventory/InventoryTab';
import { AssistantTab } from './components/assistant/AssistantTab';
import { AiAccess, getAiAccess } from './services/assistantClient';
import { RegulationsTab } from './components/regulations/RegulationsTab';
import { ToastContainer, ToastMessage } from './components/common/Toast';
import { isProfileComplete } from './utils/validation';
import { LocalWorkspaceBar } from './components/layout/LocalWorkspaceBar';
import { Loader2 } from 'lucide-react';

// Bộ đọc Excel khá nặng, chỉ tải khi mở phần xử lý chứng từ.
const DocumentWorkflow = lazy(() =>
  import('./components/wizard/DocumentWorkflow').then((m) => ({ default: m.DocumentWorkflow }))
);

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
  const [localWorkspace, setLocalWorkspace] = useState<LocalWorkspace | null>(null);
  const [editingEntry, setEditingEntry] = useState<BookEntry | null>(null);
  const [aiAccess, setAiAccess] = useState<AiAccess>('off');
  const [assistantOpened, setAssistantOpened] = useState(false);

  useEffect(() => {
    getAiAccess().then(setAiAccess);
  }, []);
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
    window.setTimeout(() => dismissToast(newToast.id), 5000);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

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

  // Mở sổ lưu trong trình duyệt, không cần đăng nhập
  const openLocal = async (workspace: LocalWorkspace) => {
    dataService.openLocalWorkspace(workspace);
    setLocalWorkspace(workspace);
    const saved = await dataService.loadProfile();
    setProfile(saved);
    startWorkspaceSubscriptions(LOCAL_USER_ID);
    setActiveTab('overview');
    window.scrollTo({ top: 0 });
  };

  const withStorage = (action: () => Promise<void>) => {
    action().catch(() =>
      showToast('warning', 'Không mở được sổ', 'Trình duyệt đang chặn lưu dữ liệu cho trang này.')
    );
  };

  const handleTryApp = () =>
    withStorage(() =>
      openLocal(
        LocalWorkspace.exists(localStorage)
          ? LocalWorkspace.open(localStorage)
          : LocalWorkspace.create(localStorage, buildSampleWorkspace(new Date()))
      )
    );

  const handleStartOwnLocal = () => {
    const question = localWorkspace?.isSample
      ? 'Xóa dữ liệu mẫu và nhập thông tin hộ của bạn?'
      : 'Xóa toàn bộ sổ đang lưu trên trình duyệt này? Không khôi phục được.';
    if (window.confirm(question)) {
      withStorage(() => openLocal(LocalWorkspace.create(localStorage)));
    }
  };

  const handleExitLocal = () => {
    dataService.setAuthUser(null);
    setLocalWorkspace(null);
    setProfile(null);
    setEntries([]);
    setInventoryItems([]);
    setInventoryMoves([]);
    setCombos([]);
    setActiveTab('home');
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

  // Start workspace real-time subscriptions in the background
  const startWorkspaceSubscriptions = (uid: string) => {
    dataService.unsubscribeAll();

    // Guard against stale user session
    if (dataService.getUserId() !== uid) {
      return;
    }

    // 1. Subscribe to Book Entries
    dataService.subscribeBookEntries(
      (loadedEntries) => {
        if (dataService.getUserId() === uid) {
          setEntries(loadedEntries);
        }
      },
      (err) => {
        console.warn('Background sync: book entries listener error', err?.code || err);
        showToast(
          'warning',
          'Đồng bộ sổ kế toán',
          'Không thể kết nối dữ liệu sổ sách thời gian thực. Bạn vẫn có thể thao tác ngoại tuyến.'
        );
      }
    );

    // 2. Subscribe to Inventory Items
    dataService.subscribeInventory(
      (items) => {
        if (dataService.getUserId() === uid) {
          setInventoryItems(items);
        }
      },
      (err) => {
        console.warn('Background sync: inventory listener error', err?.code || err);
        showToast(
          'warning',
          'Đồng bộ kho hàng',
          'Không thể kết nối dữ liệu vật tư kho hàng thời gian thực.'
        );
      }
    );

    // 3. Subscribe to Inventory Moves
    dataService.subscribeInventoryMoves(
      (moves) => {
        if (dataService.getUserId() === uid) {
          setInventoryMoves(moves);
        }
      },
      (err) => {
        console.warn('Background sync: inventory moves listener error', err?.code || err);
      }
    );

    // 4. Subscribe to Combo Recipes
    dataService.subscribeCombos(
      (cmb) => {
        if (dataService.getUserId() === uid) {
          setCombos(cmb);
        }
      },
      (err) => {
        console.warn('Background sync: combos listener error', err?.code || err);
      }
    );
  };

  // Auth & Profile Lifecycle Listener
  useEffect(() => {
    let activeSessionUid: string | null = null;

    const unsubscribeAuth = subscribeAuth(async (user) => {
      setIsAuthLoading(false);
      setCurrentUser(user);

      if (user) {
        activeSessionUid = user.uid;
        setLocalWorkspace(null);
        dataService.setAuthUser(user.uid);
        setIsProfileLoading(true);

        try {
          const loadedProfile = await dataService.loadProfile();

          // Guard against stale asynchronous results from a previous user session
          if (activeSessionUid !== user.uid) {
            return;
          }

          setProfile(loadedProfile);
          setIsProfileLoading(false);

          if (loadedProfile && isProfileComplete(loadedProfile)) {
            // Set tab to overview if coming from public home
            setActiveTab((prev) => (prev === 'home' ? 'overview' : prev));
            // Start real-time background subscriptions without blocking UI
            startWorkspaceSubscriptions(user.uid);
          } else {
            // Needs onboarding
            setEntries([]);
            setInventoryItems([]);
            setInventoryMoves([]);
            setCombos([]);
          }
        } catch (err) {
          console.error('Error initializing user workspace:', err);
          if (activeSessionUid === user.uid) {
            setProfile(null);
            setIsProfileLoading(false);
          }
        }
      } else {
        // Logged out
        activeSessionUid = null;
        dataService.setAuthUser(null);
        setProfile(null);
        setIsProfileLoading(false);
        setEntries([]);
        setInventoryItems([]);
        setInventoryMoves([]);
        setCombos([]);
        setActiveTab('home');
      }
    });

    return () => {
      unsubscribeAuth();
      dataService.unsubscribeAll();
    };
  }, []);

  // Completion of Onboarding Wizard
  const handleOnboardingSuccess = (savedProfile: BusinessProfile) => {
    // 1. Immediately set the saved profile in React state
    setProfile(savedProfile);
    // 2. Immediately set isProfileLoading to false
    setIsProfileLoading(false);
    // 3. Immediately set active tab to overview
    setActiveTab('overview');
    // 4. Render dashboard immediately

    // 5. Start background subscriptions without blocking the user
    const uid = dataService.getUserId();
    if (uid) startWorkspaceSubscriptions(uid);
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
      showToast('success', 'Đã xóa chứng từ', 'Phiếu kho đi kèm (nếu có) cũng đã được hoàn lại.');
    } catch (err: any) {
      showToast('warning', 'Lỗi xóa chứng từ', err.message || 'Không thể xóa chứng từ.');
    }
  };

  // Navigation tab switcher with auth guard
  const handleTabChange = (tab: NavigationTab) => {
    if (!currentUser && !localWorkspace && tab !== 'home' && tab !== 'regulations') {
      setActiveTab('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (tab !== 'workflow') setEditingEntry(null);
    if (tab === 'assistant') setAssistantOpened(true);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditEntry = (entry: BookEntry) => {
    setEditingEntry(entry);
    handleTabChange('workflow');
  };

  const handleNewWorkflow = () => {
    setEditingEntry(null);
    handleTabChange('workflow');
  };

  // Full page initial loading state
  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl border border-[#D9E2EC] shadow-sm text-center max-w-sm w-full space-y-4">
          <Loader2 className="w-10 h-10 text-[#0B5AA7] animate-spin mx-auto" />
          <div>
            <h2 className="text-base font-bold text-[#083B66]">Ledgerstead</h2>
            <p className="text-xs text-[#64748B] mt-1">Đang kết nối hệ thống kế toán...</p>
          </div>
        </div>
      </div>
    );
  }

  const isSignedIn = Boolean(currentUser);
  const hasAssistant = aiAccess === 'open' || (aiAccess === 'login' && isSignedIn);
  const isWorkspaceOpen = isSignedIn || localWorkspace !== null;
  const isProfileReady = isWorkspaceOpen && profile && isProfileComplete(profile);

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#1F2937] flex flex-col selection:bg-[#0B5AA7] selection:text-white">
      {/* HEADER BAR */}
      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        currentUser={currentUser}
        isLocal={localWorkspace !== null}
        hasAssistant={hasAssistant}
        profile={profile}
        entryCount={entries.length}
        onLogin={isFirebaseConfigured() ? handleLogin : undefined}
        onLogout={handleLogout}
        onOpenProfileModal={() => setShowEditProfileModal(true)}
      />

      {localWorkspace && (
        <LocalWorkspaceBar
          isSample={localWorkspace.isSample}
          onStartOwn={handleStartOwnLocal}
          onExit={handleExitLocal}
        />
      )}

      {/* MAIN CONTENT ROUTING */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {!isWorkspaceOpen ? (
          /* PUBLIC AREA (SIGNED OUT) */
          activeTab === 'regulations' ? (
            <RegulationsTab />
          ) : (
            <PublicHomePage
              onLogin={isFirebaseConfigured() ? handleLogin : undefined}
              onTry={handleTryApp}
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
              allowCertificateAI={isSignedIn}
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
                onStartNewWorkflow={handleNewWorkflow}
                onEditProfile={() => setShowEditProfileModal(true)}
              />
            )}

            {activeTab === 'workflow' && (
              <Suspense fallback={<p className="py-20 text-center text-sm">Đang mở...</p>}>
              <DocumentWorkflow
                key={editingEntry?.id || 'new'}
                currentProfile={profile}
                initialEntry={editingEntry}
                isLocal={localWorkspace !== null}
                hasOpenAi={aiAccess === 'open'}
                onEntryAdded={handleEntryAdded}
                onNavigate={handleTabChange}
                onShowToast={showToast}
                combos={combos}
                inventoryItems={inventoryItems}
              />
              </Suspense>
            )}

            {activeTab === 'ledger' && (
              <LedgerBookTab
                entries={entries}
                profile={profile}
                onShowToast={showToast}
                onEditEntry={handleEditEntry}
                onAddEntry={handleNewWorkflow}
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

            {/* Giữ lại sau lần mở đầu để không mất cuộc trò chuyện khi sang tab khác. */}
            {hasAssistant && assistantOpened && (
              <div className={activeTab === 'assistant' ? '' : 'hidden'}>
                <AssistantTab entries={entries} profile={profile} onOpenDraft={(draft) => handleEditEntry({ id: '', status: 'draft', source: 'manual', ...draft })} />
              </div>
            )}

            {activeTab === 'feedback' && currentUser && (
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
              allowCertificateAI={isSignedIn}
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
