import React, { useState, useEffect } from 'react';
import {
  NavigationTab,
  BusinessProfile,
  BookEntry,
  ImpactMetrics,
} from './types';
import {
  INITIAL_BUSINESS_PROFILE,
  INITIAL_LEDGER_ENTRIES,
  INITIAL_IMPACT_METRICS,
} from './services/mockData';
import { ledgerService } from './services/ledgerService';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { OverviewTab } from './components/dashboard/OverviewTab';
import { DocumentWorkflow } from './components/wizard/DocumentWorkflow';
import { LedgerBookTab } from './components/ledger/LedgerBookTab';
import { RegulationsTab } from './components/regulations/RegulationsTab';
import { ImpactTab } from './components/impact/ImpactTab';
import { ToastContainer, ToastMessage } from './components/common/Toast';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavigationTab>('overview');
  const [profile, setProfile] = useState<BusinessProfile>(INITIAL_BUSINESS_PROFILE);
  const [entries, setEntries] = useState<BookEntry[]>(INITIAL_LEDGER_ENTRIES);
  const [metrics, setMetrics] = useState<ImpactMetrics>(INITIAL_IMPACT_METRICS);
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

  // Auto-dismiss toast after 4.5 seconds
  useEffect(() => {
    if (toasts.length > 0) {
      const timer = setTimeout(() => {
        setToasts((prev) => prev.slice(1));
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [toasts]);

  // Handle entry addition from workflow
  const handleEntryAdded = (newEntry: BookEntry) => {
    setEntries((prev) => [newEntry, ...prev]);
    setMetrics((prev) => ({
      ...prev,
      totalDocumentsProcessed: prev.totalDocumentsProcessed + 1,
      minutesSaved: prev.minutesSaved + 8,
      estimatedCostSavedVND: prev.estimatedCostSavedVND + 30000,
    }));
  };

  // Handle reset demo
  const handleResetDemo = () => {
    ledgerService.resetDemo();
    setProfile({ ...INITIAL_BUSINESS_PROFILE });
    setEntries([...INITIAL_LEDGER_ENTRIES]);
    setMetrics({ ...INITIAL_IMPACT_METRICS });
    setActiveTab('overview');
    showToast(
      'info',
      'Đã đặt lại dữ liệu Demo',
      'Toàn bộ hồ sơ hộ kinh doanh, sổ kế toán và số liệu mẫu đã được khôi phục.'
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col selection:bg-teal-500 selection:text-white">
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
            onUpdateProfile={(p) => setProfile(p)}
            onEntryAdded={handleEntryAdded}
            onNavigate={(tab) => {
              setActiveTab(tab);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onShowToast={showToast}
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
