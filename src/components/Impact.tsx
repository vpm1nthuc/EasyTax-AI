import React, { useState } from 'react';
import { TrendingUp, Clock, FileCheck, CheckCircle2, Star, Send } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { saveFeedback } from '../services/firestoreRepository';

export default function Impact() {
  const { metrics, user, storageMode } = useAppContext();
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async () => {
    if (rating === 0) return;
    setIsSubmitting(true);
    try {
      if (storageMode === 'firestore' && user) {
        await saveFeedback(user.uid, { rating, comment });
      } else {
        // Local mode feedback stored in localStorage clearly marked as local/demo
        try {
          const raw = localStorage.getItem('kedee_local_feedback');
          const list = raw ? JSON.parse(raw) : [];
          list.push({
            id: `local-demo-fb-${Date.now()}`,
            rating,
            comment: comment ? `[Bản địa/Demo] ${comment}` : '[Bản địa/Demo]',
            createdAt: new Date().toISOString(),
            isDemo: true,
          });
          localStorage.setItem('kedee_local_feedback', JSON.stringify(list));
        } catch {
          // ignore localStorage errors
        }
      }
      setSubmitted(true);
    } catch (e: any) {
      alert(e.message || 'Không thể gửi đánh giá.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-5xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Tác động & Hiệu quả KêDễ AI</h1>
        <p className="text-[#64748B] mt-1">Đo lường giá trị thực tế hỗ trợ hộ kinh doanh tuân thủ kế toán và thuế.</p>
      </div>

      {/* Impact Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#083B66] p-6 rounded-2xl shadow-sm text-white border border-[#083B66]">
          <FileCheck className="w-8 h-8 mb-4 text-teal-300" />
          <p className="text-teal-200 text-xs font-semibold uppercase tracking-wider">Chứng từ đã xử lý</p>
          <h3 className="text-4xl font-black mt-2">{metrics?.totalDocumentsProcessed ?? 0}</h3>
          <p className="text-xs text-teal-200 mt-2 font-medium">Lưu trữ an toàn</p>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-[#D9E2EC]">
          <Clock className="w-8 h-8 mb-4 text-[#0F8B8D]" />
          <p className="text-[#64748B] text-xs font-semibold uppercase tracking-wider">Thời gian tiết kiệm</p>
          <h3 className="text-4xl font-black mt-2 text-slate-900">
            {Math.floor((metrics?.minutesSaved ?? 0) / 60)}h {(metrics?.minutesSaved ?? 0) % 60}p
          </h3>
          <p className="text-xs text-[#0F8B8D] mt-2 font-semibold">~3 phút mỗi chứng từ</p>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-[#D9E2EC]">
          <CheckCircle2 className="w-8 h-8 mb-4 text-[#16875B]" />
          <p className="text-[#64748B] text-xs font-semibold uppercase tracking-wider">Tỷ lệ hoàn thành quy trình</p>
          <h3 className="text-4xl font-black mt-2 text-slate-900">{metrics?.workflowCompletionRate ?? 0}%</h3>
          <p className="text-xs text-[#64748B] mt-2">Trích xuất & kiểm tra chuẩn xác</p>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-[#D9E2EC]">
          <TrendingUp className="w-8 h-8 mb-4 text-[#D97706]" />
          <p className="text-[#64748B] text-xs font-semibold uppercase tracking-wider">Trường cần người dùng sửa</p>
          <h3 className="text-4xl font-black mt-2 text-slate-900">{metrics?.fieldsCorrected ?? 0}</h3>
          <p className="text-xs text-[#64748B] mt-2">Con người rà soát & quyết định</p>
        </div>
      </div>

      {/* Feedback Section */}
      <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden">
        <div className="p-6 border-b border-[#D9E2EC] bg-[#F4F7FA]">
          <h2 className="text-xl font-bold text-slate-900">Đánh giá trải nghiệm người dùng</h2>
          <p className="text-[#64748B] text-sm mt-1">Ý kiến đóng góp giúp KêDễ AI phục vụ bà con hộ kinh doanh tốt hơn.</p>
        </div>
        
        <div className="p-8">
          {submitted ? (
            <div className="text-center py-8 animate-in zoom-in duration-300">
              <div className="w-16 h-16 bg-green-50 text-[#16875B] rounded-full flex items-center justify-center mx-auto mb-4 border border-green-200">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-slate-900">Cảm ơn bạn đã phản hồi!</h3>
              <p className="text-[#64748B] mt-2 text-sm">Đánh giá của bạn đã được ghi nhận vào hệ thống.</p>
              <button 
                onClick={() => { setSubmitted(false); setRating(0); setComment(''); }}
                className="mt-6 text-[#0B5AA7] font-semibold hover:underline text-sm"
              >
                Gửi thêm đánh giá khác
              </button>
            </div>
          ) : (
            <div className="max-w-xl mx-auto space-y-6">
              <div className="text-center space-y-4">
                <p className="font-semibold text-slate-800 text-base">Mức độ hài lòng với tính năng trích xuất chứng từ?</p>
                <div className="flex justify-center space-x-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      className="focus:outline-none transition-transform hover:scale-110 p-1"
                    >
                      <Star 
                        className={`w-9 h-9 ${
                          star <= (hoverRating || rating) 
                            ? 'fill-[#D97706] text-[#D97706]' 
                            : 'text-slate-200'
                        } transition-colors`} 
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Góp ý thêm (Tùy chọn)</label>
                <textarea 
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Chia sẻ thêm cảm nhận hoặc tính năng bạn mong muốn được bổ sung..."
                  className="w-full bg-[#F4F7FA] border border-[#D9E2EC] rounded-xl p-4 text-slate-800 focus:border-[#0B5AA7] focus:outline-none resize-none min-h-[110px] text-sm"
                ></textarea>
              </div>

              <button 
                onClick={handleSubmit}
                disabled={rating === 0 || isSubmitting}
                className={`w-full py-3.5 rounded-xl font-bold flex items-center justify-center space-x-2 transition-all
                  ${rating === 0 
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                    : 'bg-[#0B5AA7] hover:bg-[#083B66] text-white shadow-sm'
                  }
                `}
              >
                <span>Gửi đánh giá</span>
                {isSubmitting ? <span className="animate-spin ml-2">...</span> : <Send className="w-4 h-4 ml-2" />}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
