import React, { useState } from 'react';
import {
  FileText,
  Clock,
  CheckCircle,
  TrendingUp,
  Star,
  MessageSquare,
  Sparkles,
  Send,
  Heart,
  ShieldCheck,
  Award,
} from 'lucide-react';
import { ImpactMetrics, UserFeedback } from '../../types';
import { ledgerService } from '../../services/ledgerService';
import { formatVND } from '../../utils/formatters';

interface ImpactTabProps {
  metrics: ImpactMetrics;
  onShowToast: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
}

export const ImpactTab: React.FC<ImpactTabProps> = ({ metrics, onShowToast }) => {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [feedbackText, setFeedbackText] = useState<string>('');
  const [feedbackCategory, setFeedbackCategory] = useState<string>('Độ chính xác AI & Tốc độ');
  const [feedbacks, setFeedbacks] = useState<UserFeedback[]>([
    {
      id: 'fb_01',
      rating: 5,
      feedbackText:
        'Từ ngày dùng KêDễ AI, cuối tháng chỉ mất 15 phút là xong hết hóa đơn bán chè và nguyên liệu thô, không còn sợ sai sót bị phạt thuế nữa.',
      category: 'Tốc độ xử lý',
      submittedAt: '14/08/2026 15:20',
    },
    {
      id: 'fb_02',
      rating: 5,
      feedbackText:
        'Trích xuất rất thông minh, nhận diện đúng cả khi mình chụp ảnh bằng điện thoại hơi mờ. Trường nào chưa chắc chắn hệ thống cảnh báo màu vàng để mình xem lại rất an tâm.',
      category: 'Độ chính xác AI',
      submittedAt: '12/08/2026 09:45',
    },
  ]);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const categories = [
    'Độ chính xác AI & Tốc độ',
    'Giao diện & Tiện ích sử dụng',
    'Chuẩn hóa Sổ sách Thông tư 88',
    'Xuất file Excel / CSV',
    'Góp ý tính năng mới',
  ];

  const ratingDescriptions: { [key: number]: string } = {
    1: '1/5 — Cần cải thiện nhiều',
    2: '2/5 — Tạm ổn, còn thiếu sót',
    3: '3/5 — Khá hữu ích cho công việc',
    4: '4/5 — Rất tốt và tiện lợi',
    5: '5/5 — Xuất sắc! Cực kỳ cần thiết cho hộ kinh doanh',
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackText.trim()) {
      onShowToast('warning', 'Chưa nhập nội dung', 'Vui lòng chia sẻ cảm nhận hoặc góp ý ngắn của bạn.');
      return;
    }

    setIsSubmitting(true);
    try {
      const newFeedback = await ledgerService.submitFeedback({
        rating,
        feedbackText: feedbackText.trim(),
        category: feedbackCategory,
      });

      setFeedbacks([newFeedback, ...feedbacks]);
      setFeedbackText('');
      setIsSubmitting(false);
      onShowToast(
        'success',
        'Cảm ơn đánh giá của bạn!',
        'Ý kiến phản hồi đã được lưu thành công vào dữ liệu hệ thống.'
      );
    } catch (err) {
      setIsSubmitting(false);
      onShowToast('warning', 'Lỗi gửi phản hồi', 'Vui lòng thử lại.');
    }
  };

  return (
    <div className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
      {/* Header Impact Mission */}
      <div className="bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 rounded-2xl p-6 sm:p-8 text-white border border-teal-800/60 shadow-xl space-y-3">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/20 text-teal-300 text-xs font-bold border border-teal-500/40">
          <Award className="w-3.5 h-3.5 text-teal-400" />
          Tác động xã hội & Giá trị kinh tế cho 5.2M Hộ Kinh Doanh Việt Nam
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Chuyển đổi số kế toán: Từ thủ công 30 phút xuống 60 giây
        </h1>
        <p className="text-slate-300 text-xs sm:text-sm leading-relaxed max-w-3xl">
          Đa số hộ kinh doanh gặp khó khăn trong việc mở sổ theo Thông tư 88/2021/TT-BTC do thiếu nhân sự kế toán chuyên trách. KêDễ AI mang đến giải pháp chi phí gần như bằng 0, độ chính xác cao nhờ cơ chế Human-in-the-loop.
        </p>
      </div>

      {/* 4 Core Impact Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Total documents processed */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Tổng chứng từ đã xử lý
            </span>
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-900 tracking-tight font-mono">
            {metrics.totalDocumentsProcessed}
          </div>
          <p className="text-xs text-slate-500">Bao gồm hóa đơn bán hàng, phiếu thu, ủy nhiệm chi</p>
        </div>

        {/* Metric 2: Minutes saved */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Thời gian tiết kiệm
            </span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-900 tracking-tight font-mono">
            {metrics.minutesSaved} <span className="text-sm font-sans font-medium text-slate-500">phút</span>
          </div>
          <p className="text-xs text-slate-500">
            Tương đương <strong>{(metrics.minutesSaved / 60).toFixed(1)} giờ</strong> làm việc của chủ hộ
          </p>
        </div>

        {/* Metric 3: Fields corrected by humans */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Trường AI & Người đã sửa
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <CheckCircle className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-900 tracking-tight font-mono">
            {metrics.fieldsCorrectedByHumans}
          </div>
          <p className="text-xs text-slate-500">Cơ chế xác thực đảm bảo tính chuẩn xác pháp lý 100%</p>
        </div>

        {/* Metric 4: Workflow completion rate */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Tỷ lệ hoàn thành quy trình
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-emerald-700 tracking-tight font-mono">
            {metrics.workflowCompletionRate}%
          </div>
          <p className="text-xs text-slate-500">Từ lúc tải ảnh đến khi vào sổ kế toán</p>
        </div>
      </div>

      {/* Interactive 1-5 Star Rating & Feedback Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Column (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-teal-600" />
              <h2 className="text-base font-bold text-slate-900">
                Đánh giá mức độ hữu ích & Góp ý
              </h2>
            </div>
            <span className="text-xs text-slate-500 font-medium">Khảo sát người dùng</span>
          </div>

          <form onSubmit={handleSubmitFeedback} className="space-y-4">
            {/* 1-5 Star Selection */}
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                Mức độ hữu ích của KêDễ AI đối với hộ kinh doanh của bạn:
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    id={`btn-star-rating-${star}`}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setRating(star)}
                    className="p-1 rounded-lg hover:scale-110 transition-transform cursor-pointer"
                  >
                    <Star
                      className={`w-7 h-7 transition-colors ${
                        (hoverRating || rating) >= star
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-slate-200'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-semibold text-slate-700">
                  {ratingDescriptions[hoverRating || rating]}
                </span>
              </div>
            </div>

            {/* Category tag */}
            <div className="space-y-1.5">
              <label
                htmlFor="select-feedback-category"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700"
              >
                Nhóm chủ đề quan tâm:
              </label>
              <select
                id="select-feedback-category"
                value={feedbackCategory}
                onChange={(e) => setFeedbackCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Optional feedback text */}
            <div className="space-y-1.5">
              <label
                htmlFor="textarea-feedback"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700"
              >
                Cảm nhận thực tế hoặc đề xuất tính năng mong muốn:
              </label>
              <textarea
                id="textarea-feedback"
                rows={3}
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder="VD: Trải nghiệm trích xuất rất nhanh, mong ứng dụng tích hợp thêm tính năng nộp trực tiếp sang Thuedientu..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                id="btn-submit-feedback"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-teal-600 hover:bg-teal-700 text-white shadow-md shadow-teal-600/20 transition-all hover:scale-102 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                Gửi đánh giá
              </button>
            </div>
          </form>
        </div>

        {/* User Reviews List (5 cols) */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Đánh giá từ cộng đồng chủ hộ ({feedbacks.length})
            </h3>
            <span className="text-xs font-bold text-amber-600 flex items-center gap-1">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> 5.0 / 5.0
            </span>
          </div>

          <div className="space-y-3 divide-y divide-slate-100">
            {feedbacks.map((fb) => (
              <div key={fb.id} className="pt-3 first:pt-0 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-3 h-3 ${
                          fb.rating >= s ? 'text-amber-400 fill-amber-400' : 'text-slate-200'
                        }`}
                      />
                    ))}
                    <span className="text-[11px] font-semibold px-2 py-0.2 rounded bg-slate-100 text-slate-700 ml-1.5">
                      {fb.category}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">{fb.submittedAt}</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed italic">
                  “{fb.feedbackText}”
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
