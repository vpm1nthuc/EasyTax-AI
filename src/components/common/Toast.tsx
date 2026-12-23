import React from 'react';
import { CheckCircle, AlertTriangle, Info } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'warning' | 'info';
  title: string;
  message: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  return (
    <div className="fixed bottom-4 inset-x-4 sm:left-auto z-[100] flex flex-col gap-2 sm:w-96">
      {toasts.map(toast => (
        <div key={toast.id} className={`p-4 rounded-xl shadow-lg border animate-fadeIn flex items-start gap-3 ${toast.type === 'success' ? 'bg-emerald-50 border-emerald-200' : toast.type === 'warning' ? 'bg-amber-50 border-amber-200' : 'bg-blue-50 border-blue-200'}`}>
          <div className="shrink-0 mt-0.5">
            {toast.type === 'success' && <CheckCircle className="w-5 h-5 text-emerald-600" />}
            {toast.type === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-600" />}
            {toast.type === 'info' && <Info className="w-5 h-5 text-blue-600" />}
          </div>
          <div className="flex-1">
            <h4 className={`text-sm font-bold ${toast.type === 'success' ? 'text-emerald-900' : toast.type === 'warning' ? 'text-amber-900' : 'text-blue-900'}`}>{toast.title}</h4>
            <p className={`text-xs mt-1 ${toast.type === 'success' ? 'text-emerald-700' : toast.type === 'warning' ? 'text-amber-700' : 'text-blue-700'}`}>{toast.message}</p>
          </div>
          <button aria-label="Đóng thông báo" onClick={() => onDismiss(toast.id)} className="shrink-0 p-1 hover:bg-black/5 rounded-lg text-slate-400">
            &times;
          </button>
        </div>
      ))}
    </div>
  );
};
