import React, { useState, useEffect } from 'react';
import { ExternalLink, AlertTriangle, Scale, Search, ShieldCheck, Info } from 'lucide-react';

interface LegalRule {
  id: string;
  title: string;
  summary: string;
  effectiveDate: string;
  sourceUrl: string;
  status: 'active' | 'inactive';
}

const OFFICIAL_RULES: LegalRule[] = [
  {
    id: '152-2025',
    title: 'Thông tư 152/2025/TT-BTC',
    summary: 'Hướng dẫn chế độ kế toán áp dụng cho hộ kinh doanh, cá nhân kinh doanh (Bao gồm hướng dẫn lập mẫu sổ S1-HKD).',
    effectiveDate: '2026-01-01',
    sourceUrl: 'https://vanban.chinhphu.vn/?docid=216533&pageid=27160',
    status: 'active'
  },
  {
    id: '18-2026',
    title: 'Thông tư 18/2026/TT-BTC',
    summary: 'Quy định về hồ sơ, thủ tục quản lý thuế đối với hộ kinh doanh, cá nhân kinh doanh.',
    effectiveDate: '2026-03-05',
    sourceUrl: 'https://vanban.chinhphu.vn/?docid=217174&pageid=27160',
    status: 'active'
  },
  {
    id: '50-2026',
    title: 'Thông tư 50/2026/TT-BTC',
    summary: 'Sửa đổi, bổ sung một số điều của Thông tư 18/2026/TT-BTC.',
    effectiveDate: '2026-05-13',
    sourceUrl: 'https://vanban.chinhphu.vn/?docid=218092&pageid=27160',
    status: 'active'
  }
];

export default function Regulations() {
  const [rules, setRules] = useState<LegalRule[]>(OFFICIAL_RULES);
  const [searchTerm, setSearchTerm] = useState('');

  const filteredRules = rules.filter(r => 
    r.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
    r.summary.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-500 max-w-5xl mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Quy định Pháp luật & Thuế HKD</h1>
          <p className="text-[#64748B] mt-1">
            Cơ sở pháp lý chuẩn mực của Bộ Tài chính được KêDễ AI sử dụng làm căn cứ hỗ trợ kế toán.
          </p>
        </div>
      </div>

      {/* Mandatory Legal Disclaimer */}
      <div className="bg-amber-50 border-2 border-amber-200 rounded-xl p-4 flex items-start space-x-3 text-amber-900">
        <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-[#D97706]" />
        <div>
          <p className="font-bold text-amber-900 text-sm">Lưu ý quan trọng</p>
          <p className="text-xs text-amber-800 mt-1 leading-relaxed">
            Thông tin dùng để hỗ trợ tham khảo, cần đối chiếu nguồn chính thức trước khi thực hiện.
            Phần mềm áp dụng đúng các quy định từ Thông tư của Bộ Tài chính và không tự ý đưa ra kết luận pháp lý thay cơ quan thuế.
          </p>
        </div>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[#64748B] absolute left-4 top-1/2 transform -translate-y-1/2" />
        <input 
          type="text" 
          placeholder="Tìm kiếm thông tư, nghị định, biểu thuế..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full pl-11 pr-4 py-3 bg-white border border-[#D9E2EC] rounded-xl shadow-sm text-sm focus:border-[#0B5AA7] focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredRules.map(rule => (
          <div key={rule.id} className="bg-white p-6 rounded-2xl shadow-sm border border-[#D9E2EC] hover:shadow transition-shadow flex flex-col h-full">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center space-x-2 text-[#083B66] bg-blue-50 px-3 py-1 rounded-lg border border-blue-100">
                <Scale className="w-4 h-4 text-[#0B5AA7]" />
                <span className="font-bold text-sm">{rule.title}</span>
              </div>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                rule.status === 'active' 
                  ? 'bg-green-50 text-[#16875B] border-green-200' 
                  : 'bg-slate-100 text-[#64748B] border-slate-200'
              }`}>
                {rule.status === 'active' ? 'Đang có hiệu lực' : 'Hết hiệu lực'}
              </span>
            </div>
            
            <p className="text-slate-700 text-sm leading-relaxed flex-1">
              {rule.summary}
            </p>
            
            <div className="mt-6 pt-4 border-t border-[#D9E2EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="text-[#64748B] flex items-center space-x-1.5 font-medium">
                <ShieldCheck className="w-4 h-4 text-[#0F8B8D]" />
                <span>Hiệu lực từ: {new Date(rule.effectiveDate).toLocaleDateString('vi-VN')}</span>
              </div>
              <a 
                href={rule.sourceUrl}
                target="_blank"
                rel="noopener noreferrer" 
                className="text-[#0B5AA7] hover:text-[#083B66] font-bold flex items-center"
              >
                Đối chiếu văn bản gốc <ExternalLink className="w-3.5 h-3.5 ml-1" />
              </a>
            </div>
          </div>
        ))}
      </div>
      
      {filteredRules.length === 0 && (
        <div className="text-center p-12 bg-white rounded-2xl border border-[#D9E2EC]">
          <p className="text-[#64748B] text-sm">Không tìm thấy quy định pháp luật nào phù hợp.</p>
        </div>
      )}
    </div>
  );
}
