import React, { useState } from 'react';
import { loginWithGoogle } from '../lib/firebase';
import { Loader2 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';

export default function AuthScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { startLocalMode } = useAppContext();

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await loginWithGoogle();
    } catch (e: any) {
      setError(e.message || 'Có lỗi xảy ra khi đăng nhập.');
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4">
      <div className="bg-white p-8 rounded-2xl shadow-sm border border-[#D9E2EC] max-w-md w-full text-center">
        <div className="w-16 h-16 bg-[#0B5AA7] rounded-xl flex items-center justify-center mx-auto mb-6">
          <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
        </div>
        
        <h2 className="text-2xl font-bold text-[#1F2937] mb-2">Đăng nhập KêDễ AI</h2>
        <p className="text-[#64748B] mb-8">Vui lòng đăng nhập để lưu trữ an toàn dữ liệu kế toán của bạn.</p>

        {error && (
          <div className="mb-6 p-3 bg-[#C0392B]/10 text-[#C0392B] rounded-lg text-sm">
            {error}
          </div>
        )}

        <button
          onClick={handleLogin}
          disabled={loading}
          className="w-full bg-[#0B5AA7] hover:bg-[#083B66] text-white py-3 px-4 rounded-lg font-medium transition-colors flex items-center justify-center gap-2 mb-4"
        >
          {loading ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Đang kết nối...</span>
            </>
          ) : (
            <>
              <svg className="w-5 h-5 bg-white rounded-full p-0.5" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              <span>Đăng nhập với Google</span>
            </>
          )}
        </button>

        <button
          onClick={startLocalMode}
          disabled={loading}
          className="w-full bg-[#F4F7FA] hover:bg-[#D9E2EC] text-[#64748B] hover:text-[#1F2937] py-3 px-4 rounded-lg font-medium transition-colors"
        >
          Tiếp tục với dữ liệu demo cục bộ
        </button>
      </div>
    </div>
  );
}
