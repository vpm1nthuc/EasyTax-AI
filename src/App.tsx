import React, { useState, useEffect } from 'react';
import {
  NavigationTab,
  BusinessProfile,
  BookEntry,
  ImpactMetrics,
  InventoryItem,
  InventoryMove,
  ComboRecipe,
} from './types';
import { dataService, DEFAULT_DEMO_PROFILE } from './services/dataService';
import { subscribeAuth } from './lib/firebase';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { OverviewTab } from './components/dashboard/OverviewTab';
import { DocumentWorkflow } from './components/wizard/DocumentWorkflow';
import { LedgerBookTab } from './components/ledger/LedgerBookTab';
import { InventoryTab } from './components/inventory/InventoryTab';
import { RegulationsTab } from './components/regulations/RegulationsTab';
import { ImpactTab } from './components/impact/ImpactTab';
import { ToastContainer, ToastMessage } from './components/common/Toast';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavigationTab>('overview');
  const [profile, setProfile] = useState<BusinessProfile>(DEFAULT_DEMO_PROFILE);
  const [entries, setEntries] = useState<BookEntry[]>([]);
  const [metrics, setMetrics] = useState<ImpactMetrics>({
    totalDocumentsProcessed: 0,
    confirmedEntries: 0,
    minutesSaved: 0,
    estimatedCostSavedVND: 0,
    fieldsCorrected: 0,
    workflowCompletionRate: 100,
  });
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryMoves, setInventoryMoves] = useState<InventoryMove[]>([]);
  const [combos, setCombos] = useState<ComboRecipe[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Toast Helper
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

  // Auth & Data Initialization
  useEffect(() => {
    const unsubscribeAuth = subscribeAuth(async (user) => {
      dataService.setAuthUser(user ? user.uid : null);

      // Load Profile
      const p = await dataService.loadProfile();
      setProfile(p);

      // Load Inventory, Moves, Combos
      const [inv, moves, cmb] = await Promise.all([
        dataService.loadInventory(),
        dataService.loadInventoryMoves(),
        dataService.loadCombos(),
      ]);
      setInventoryItems(inv);
      setInventoryMoves(moves);
      setCombos(cmb);

      // Subscribe to Book Entries
      const unsubscribeEntries = dataService.subscribeBookEntries(async (loadedEntries) => {
        setEntries(loadedEntries);
        const m = await dataService.getMetrics();
        setMetrics(m);
      });

      return () => {
        unsubscribeEntries();
      };
    });

    return () => unsubscribeAuth();
  }, []);

  // Handle Profile Update
  const handleUpdateProfile = async (newProfile: BusinessProfile) => {
    try {
      const saved = await dataService.saveProfile(newProfile);
      setProfile(saved);
    } catch (e: any) {
      showToast('warning', 'Lỗi lưu hồ sơ', e.message);
    }
  };

  // Handle entry addition from workflow
  const handleEntryAdded = async (newEntry: BookEntry) => {
    setEntries((prev) => {
      const exists = prev.some((e) => e.id === newEntry.id);
      return exists ? prev.map((e) => (e.id === newEntry.id ? newEntry : e)) : [newEntry, ...prev];
    });

    // Refresh metrics & inventory moves
    const [m, moves] = await Promise.all([
      dataService.getMetrics(),
      dataService.loadInventoryMoves(),
    ]);
    setMetrics(m);
    setInventoryMoves(moves);
  };

  // Handle entry deletion
  const handleDeleteEntry = async (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    const m = await dataService.getMetrics();
    setMetrics(m);
  };

  // Handle reset demo
  const handleResetDemo = async () => {
    dataService.setAuthUser(null);
    const p = await dataService.loadProfile();
    const ent = await dataService.loadBookEntries();
    const inv = await dataService.loadInventory();
    const cmb = await dataService.loadCombos();
    const moves = await dataService.loadInventoryMoves();
    const m = await dataService.getMetrics();

    setProfile(p);
    setEntries(ent);
    setInventoryItems(inv);
    setCombos(cmb);
    setInventoryMoves(moves);
    setMetrics(m);

    setActiveTab('overview');
    showToast(
      'info',
      'Đã đặt lại dữ liệu Demo',
      'Hồ sơ hộ kinh doanh, sổ Mẫu S2a-HKD và định mức kho đã được khôi phục.'
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#1F2937] flex flex-col selection:bg-[#0B5AA7] selection:text-white">
      {/* Header Bar */}
      <Header
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        profile={profile}
        entryCount={entries.length}
        onResetDemo={handleResetDemo}
        onUpdateProfile={handleUpdateProfile}
        onShowToast={showToast}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'overview' && (
          <OverviewTab
            profile={profile}
            entries={entries}
            metrics={metrics}
            onNavigate={(tab) => {
              setActiveTab(tab);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onStartNewWorkflow={() => {
              setActiveTab('workflow');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeTab === 'workflow' && (
          <DocumentWorkflow
            currentProfile={profile}
            onUpdateProfile={handleUpdateProfile}
            onEntryAdded={handleEntryAdded}
            onNavigate={(tab) => {
              setActiveTab(tab);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onShowToast={showToast}
            combos={combos}
            inventoryItems={inventoryItems}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerBookTab
            entries={entries}
            profile={profile}
            onNavigate={(tab) => {
              setActiveTab(tab);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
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

        {activeTab === 'impact' && (
          <ImpactTab metrics={metrics} onShowToast={showToast} />
        )}
      </main>

      {/* Footer */}
      <Footer
        onTabChange={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Toast Notification Container */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
