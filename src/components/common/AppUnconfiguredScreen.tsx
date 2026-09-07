import React from 'react';
import { AlertTriangle, Settings, RefreshCw, FileText } from 'lucide-react';
import { getMissingFirebaseConfig } from '../../lib/firebase';

export const AppUnconfiguredScreen: React.FC = () => {
  const missingVars = getMissingFirebaseConfig();

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white rounded-xl shadow-sm border border-[#D9E2EC] p-6 md:p-8">
        <div className="flex items-center space-x-3 mb-4">
          <div className="w-12 h-12 rounded-lg bg-amber-50 flex items-center justify-center text-[#D97706] shrink-0 border border-amber-200">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#1F2937]">Ứng dụng chưa được cấu hình</h1>
            <p className="text-sm text-[#64748B]">KêDễ AI cần các biến môi trường Firebase để hoạt động</p>
          </div>
        </div>

        <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-4 mb-5 text-sm text-[#1F2937]">
          <p className="font-semibold text-amber-900 mb-2">Các biến môi trường Firebase Client đang thiếu:</p>
          <ul className="list-disc pl-5 space-y-1 font-mono text-xs text-amber-950">
            {missingVars.map((varName) => (
              <li key={varName} className="font-bold">{varName}</li>
            ))}
          </ul>
        </div>

        <div className="space-y-3 text-sm text-[#64748B] mb-6">
          <p className="flex items-start gap-2">
            <Settings className="w-4 h-4 text-[#0B5AA7] shrink-0 mt-0.5" />
            <span>Vui lòng bổ sung các biến trên trong tệp <code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-slate-800">.env</code> hoặc cấu hình biến môi trường trên nền tảng triển khai (Cloud Run / Vercel / GitHub Actions).</span>
          </p>
          <p className="flex items-start gap-2">
            <FileText className="w-4 h-4 text-[#0F8B8D] shrink-0 mt-0.5" />
            <span>Xem hướng dẫn chi tiết trong tệp <code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-slate-800">CONFIGURATION.md</code> tại thư mục gốc của dự án.</span>
          </p>
        </div>

        <div className="border-t border-[#D9E2EC] pt-4 flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => window.location.reload()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-lg font-medium text-sm transition-colors shadow-sm"
          >
            <RefreshCw className="w-4 h-4" />
            Tải lại trang sau khi cấu hình
          </button>
        </div>
      </div>
    </div>
  );
};
