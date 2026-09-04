import React, { useState, useEffect } from 'react';
import { 
  Star, 
  MessageSquare, 
  Send, 
  CheckCircle2, 
  Loader2, 
  AlertCircle,
  ShieldCheck,
  User,
  LogIn
} from 'lucide-react';
import { UserFeedback } from '../../types';
import { dataService, CURATED_PUBLIC_FEEDBACKS } from '../../services/dataService';

interface FeedbackPageProps {
  currentUser: any | null;
  onLogin?: () => void;
  onShowToast: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
}

export const FeedbackPage: React.FC<FeedbackPageProps> = ({
  currentUser,
  onLogin,
  onShowToast,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [feedbackText, setFeedbackText] = useState<string>('');
  const [category, setCategory] = useState<string>('Trích xuất chứng từ');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [feedbacks, setFeedbacks] = useState<UserFeedback[]>(CURATED_PUBLIC_FEEDBACKS);
  const [isLoadingFeedbacks, setIsLoadingFeedbacks] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setIsLoadingFeedbacks(true);
    dataService
      .loadFeedbacks()
      .then((list) => {
        if (isMounted) {
          setFeedbacks(list.length > 0 ? list : CURATED_PUBLIC_FEEDBACKS);
          setIsLoadingFeedbacks(false);
        }
      })
      .catch(() => {
        if (isMounted) setIsLoadingFeedbacks(false);
      });

    return () => {
      isMounted = false;
    };
  }, [currentUser]);

  const categories = [
    'Trích xuất chứng từ',
    'Lập Sổ S2a-HKD Thông tư 88',
    'Xuất tệp Excel .XLSX',
    'Kho & Định mức vật liệu',
    'Tra cứu quy định thuế',
    'Góp ý tính năng mới',
  ];

  const ratingDescriptions: Record<number, string> = {
    1: '1/5 — Cần cải thiện nhiều',
    2: '2/5 — Tạm ổn, còn thiếu sót',
    3: '3/5 — Hữu ích cho công việc',
    4: '4/5 — Rất tốt và chuẩn xác',
    5: '5/5 — Xuất sắc! Rất thiết thực cho HKD',
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentUser) {
      onShowToast('warning', 'Yêu cầu đăng nhập', 'Vui lòng đăng nhập với Google để gửi đánh giá.');
      return;
    }

    const trimmed = feedbackText.trim();
    if (!trimmed) {
      onShowToast('warning', 'Chưa nhập nội dung', 'Vui lòng chia sẻ cảm nhận hoặc góp ý của bạn.');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await dataService.submitFeedback({
        rating,
        feedbackText: trimmed,
        category,
      });

      setFeedbacks([created, ...feedbacks]);
      setFeedbackText('');
      onShowToast(
        'success',
        'Cảm ơn bạn đã đánh giá!',
        'Ý kiến phản hồi đã được ghi nhận thành công.'
      );
    } catch (err: any) {
      console.error('Submit feedback error:', err);
      onShowToast('warning', 'Lỗi gửi đánh giá', err.message || 'Vui lòng thử lại sau.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl mx-auto py-4 animate-fadeIn">
      {/* HEADER BANNER */}
      <div className="bg-white p-6 sm:p-8 rounded-2xl border border-[#D9E2EC] shadow-xs space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0B5AA7] flex items-center justify-center">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#083B66] tracking-tight">
              Đánh giá & Góp ý người dùng
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B]">
              KêDễ AI trân trọng mọi ý kiến đóng góp từ các hộ kinh doanh để nâng cao chất lượng và độ chuẩn xác của sổ sách kế toán.
            </p>
          </div>
        </div>
      </div>

      {/* SUBMISSION FORM OR LOGIN PROMPT */}
      {currentUser ? (
        <div className="bg-white p-6 sm:p-8 rounded-2xl border border-[#D9E2EC] shadow-xs space-y-6">
          <div className="border-b border-[#D9E2EC] pb-4">
            <h2 className="text-base font-bold text-[#1F2937]">Gửi đánh giá hoặc đóng góp ý kiến</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Đang đăng nhập bằng tài khoản: <span className="font-semibold text-[#0B5AA7]">{currentUser.email || currentUser.displayName}</span>
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* STAR RATING */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#1F2937] uppercase tracking-wider">
                Mức độ hài lòng
              </label>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      className="p-1 cursor-pointer transition-transform hover:scale-110 focus:outline-none"
                    >
                      <Star
                        className={`w-7 h-7 transition-colors ${
                          star <= (hoverRating || rating)
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <span className="text-xs text-[#64748B] font-medium ml-2">
                  {ratingDescriptions[hoverRating || rating]}
                </span>
              </div>
            </div>

            {/* CATEGORY */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#1F2937] uppercase tracking-wider">
                Chủ đề góp ý
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9E2EC] text-sm text-[#1F2937] bg-white focus:outline-none focus:border-[#0B5AA7] focus:ring-2 focus:ring-[#0B5AA7]/20 transition-all cursor-pointer"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* TEXT */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#1F2937] uppercase tracking-wider">
                Nội dung chia sẻ hoặc đề xuất
              </label>
              <textarea
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder="Ví dụ: Tính năng trích xuất rất tiện lợi, mong KêDễ AI hỗ trợ thêm mẫu báo cáo thuế theo quý..."
                rows={3}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9E2EC] text-sm text-[#1F2937] placeholder:text-slate-400 bg-white focus:outline-none focus:border-[#0B5AA7] focus:ring-2 focus:ring-[#0B5AA7]/20 transition-all resize-none"
              />
            </div>

            {/* SUBMIT BUTTON */}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-2.5 rounded-xl text-sm font-bold text-white bg-[#0B5AA7] hover:bg-[#083B66] transition-all shadow-xs flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang gửi...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Gửi đánh giá</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="bg-white p-6 sm:p-8 rounded-2xl border border-[#D9E2EC] shadow-xs text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#0B5AA7] flex items-center justify-center mx-auto">
            <LogIn className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-bold text-[#083B66]">
              Bạn muốn gửi đánh giá hoặc góp ý?
            </h3>
            <p className="text-xs text-[#64748B]">
              Vui lòng đăng nhập bằng tài khoản Google để gửi đánh giá hoặc góp ý cho KêDễ AI.
            </p>
          </div>
          {onLogin && (
            <button
              onClick={onLogin}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white bg-[#0B5AA7] hover:bg-[#083B66] transition-all shadow-xs cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>Đăng nhập với Google</span>
            </button>
          )}
        </div>
      )}

      {/* FEEDBACK LIST */}
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-bold text-[#1F2937] uppercase tracking-wider">
            Ý kiến phản hồi từ cộng đồng hộ kinh doanh ({feedbacks.length})
          </h3>
        </div>

        <div className="space-y-3">
          {feedbacks.map((fb) => (
            <div
              key={fb.id}
              className="p-5 bg-white rounded-2xl border border-[#D9E2EC] shadow-xs space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex items-center">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-4 h-4 ${
                          s <= fb.rating
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                  {fb.category && (
                    <span className="text-[11px] font-bold text-[#0B5AA7] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100">
                      {fb.category}
                    </span>
                  )}
                </div>
                {fb.submittedAt && (
                  <span className="text-xs text-[#64748B]">{fb.submittedAt}</span>
                )}
              </div>

              <p className="text-xs sm:text-sm text-[#1F2937] leading-relaxed">
                {fb.feedbackText || fb.comment}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
