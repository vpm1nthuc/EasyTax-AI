import React from 'react';
import { BusinessProfile, BookEntry, ImpactMetrics, NavigationTab } from '../../types';
import { ArrowRight, FileText, CheckCircle, Clock } from 'lucide-react';
import { formatVND } from '../../utils/formatters';

interface OverviewTabProps {
  profile: BusinessProfile;
  entries: BookEntry[];
  metrics: ImpactMetrics;
  onNavigate: (tab: NavigationTab) => void;
  onStartNewWorkflow: () => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({ profile, entries, metrics, onNavigate, onStartNewWorkflow }) => {
  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Hero Welcome */}
      <div className="bg-slate-900 rounded-2xl p-8 sm:p-10 text-white relative overflow-hidden shadow-xl">
        <div className="relative z-10 space-y-4">
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">Xin chào, {profile.name}</h2>
          <p className="text-slate-300 max-w-xl text-sm sm:text-base leading-relaxed">
            Hệ thống trợ lý kế toán AI KêDễ đã sẵn sàng. Trích xuất thông tin chứng từ, hóa đơn vào sổ Mẫu S2a-HKD hoàn toàn tự động chỉ trong 60 giây.
          </p>
          <div className="pt-4">
            <button
              onClick={onStartNewWorkflow}
              className="bg-teal-500 hover:bg-teal-400 text-white px-6 py-3 rounded-xl font-bold text-sm transition-all shadow-lg hover:shadow-teal-500/25 flex items-center gap-2 cursor-pointer"
            >
              <FileText className="w-5 h-5" />
              Xử lý Chứng từ Mới
            </button>
          </div>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase">Chứng từ đã xử lý</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{metrics.totalDocumentsProcessed}</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase">Thời gian tiết kiệm</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{(metrics.minutesSaved / 60).toFixed(1)} giờ</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex items-center justify-between cursor-pointer hover:border-teal-300 transition-colors" onClick={() => onNavigate('ledger')}>
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase">Giao dịch trong sổ</p>
            <p className="text-2xl font-bold text-teal-600 mt-1">{entries.length}</p>
          </div>
          <ArrowRight className="w-5 h-5 text-teal-600" />
        </div>
      </div>
    </div>
  );
};
