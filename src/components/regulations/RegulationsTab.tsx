import React, { useState } from 'react';
import {
  Scale,
  ExternalLink,
  ShieldAlert,
  Calendar,
  BookOpen,
  CheckCircle,
  FileText,
  Clock,
  Search,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { LegalRule, ComplianceTask } from '../../types';
import { INITIAL_LEGAL_RULES, INITIAL_COMPLIANCE_TASKS } from '../../services/mockData';

export const RegulationsTab: React.FC = () => {
  const [rules] = useState<LegalRule[]>(INITIAL_LEGAL_RULES);
  const [tasks] = useState<ComplianceTask[]>(INITIAL_COMPLIANCE_TASKS);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const categories = ['all', 'Chế độ kế toán', 'Hóa đơn điện tử', 'Thuế & Lệ phí'];

  const filteredRules = rules.filter((r) => {
    const matchCategory = selectedCategory === 'all' || r.category === selectedCategory;
    const matchSearch =
      r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.appliesTo.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCategory && matchSearch;
  });

  return (
    <div className="space-y-8 animate-fadeIn max-w-6xl mx-auto">
      {/* Mandatory Official Legal Disclaimer Banner */}
      <div className="bg-amber-50 rounded-2xl p-5 sm:p-6 border-2 border-amber-300 shadow-xs space-y-2 text-amber-950">
        <div className="flex items-center gap-2 text-amber-900 font-bold text-sm uppercase tracking-wider">
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0" />
          Lưu ý pháp lý & Nguyên tắc tham khảo
        </div>
        <p className="text-sm font-semibold leading-relaxed">
          “Thông tin dùng để hỗ trợ tham khảo, cần đối chiếu nguồn chính thức trước khi thực hiện.”
        </p>
        <p className="text-xs text-amber-800 leading-relaxed">
          KêDễ AI trích dẫn các văn bản quy phạm pháp luật hiện hành từ Cổng thông tin điện tử Chính phủ, Bộ Tài chính và Tổng cục Thuế Việt Nam để hỗ trợ hộ kinh doanh nắm bắt nghĩa vụ kế toán và hóa đơn chứng từ.
        </p>
      </div>

      {/* Header and Category Filter */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-teal-600" />
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Quy Định & Chế Độ Kế Toán Hộ Kinh Doanh
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Hệ thống văn bản quy phạm pháp luật áp dụng cho hộ nộp thuế theo phương pháp kê khai
            </p>
          </div>

          {/* Search */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo số thông tư, từ khóa..."
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat === 'all' ? 'Tất cả quy định' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Legal Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filteredRules.map((rule) => (
          <div
            key={rule.id}
            id={`card-rule-${rule.id}`}
            className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between space-y-4"
          >
            <div className="space-y-3">
              {/* Badges */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                  {rule.category}
                </span>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>Hiệu lực từ: <strong>{rule.effectiveDate}</strong></span>
                  <span className="px-2 py-0.2 rounded-full bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                    {rule.status}
                  </span>
                </div>
              </div>

              {/* Title & Summary */}
              <h2 className="text-base font-bold text-slate-900 leading-snug">
                {rule.title}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {rule.summary}
              </p>

              {/* Applies to */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-[11px] text-slate-700">
                <span className="font-semibold text-slate-900 block mb-0.5">Đối tượng áp dụng:</span>
                {rule.appliesTo}
              </div>

              {/* Key Takeaways */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider block">
                  Điểm cốt lõi cần nhớ:
                </span>
                <ul className="space-y-1 text-xs text-slate-600">
                  {rule.keyTakeaways.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-teal-500 mt-1.5 shrink-0"></span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Official Source Link (Placeholder label clearly indicated) */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
              <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                Nguồn: <span className="font-medium text-slate-700">{rule.officialSource}</span>
              </div>

              <a
                href={rule.officialSourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-700 hover:underline shrink-0"
              >
                <span>Nguồn chính thức (Tham chiếu)</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ))}
      </div>

      {/* Compliance Task & Deadline Calendar */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-teal-600" />
            <h2 className="text-base font-bold text-slate-900">
              Lịch Tuân Thủ Nghĩa Vụ Kế Toán & Thuế 2026
            </h2>
          </div>
          <span className="text-xs text-slate-500 font-medium">Hộ Kê Khai</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tasks.map((t) => (
            <div
              key={t.id}
              className={`p-4 rounded-xl border text-xs space-y-2 ${
                t.status === 'urgent'
                  ? 'bg-amber-50/60 border-amber-300 text-amber-950'
                  : t.status === 'completed'
                  ? 'bg-emerald-50/50 border-emerald-200 text-emerald-950'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{t.period}</span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.2 rounded-full ${
                    t.status === 'urgent'
                      ? 'bg-amber-200 text-amber-900'
                      : t.status === 'completed'
                      ? 'bg-emerald-200 text-emerald-900'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {t.status === 'urgent'
                    ? 'Sắp đến hạn'
                    : t.status === 'completed'
                    ? 'Đã hoàn thành'
                    : 'Đang theo dõi'}
                </span>
              </div>
              <div className="font-semibold text-slate-900">{t.title}</div>
              <p className="text-[11px] text-slate-600 leading-relaxed">{t.description}</p>
              <div className="text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-200/60">
                Hạn chót: <strong>{t.dueDate}</strong>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
