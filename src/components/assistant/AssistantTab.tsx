import React, { useEffect, useRef, useState } from 'react';
import type { Content } from '@google/genai';
import { ArrowRight, ExternalLink, Loader2, RotateCcw, Send } from 'lucide-react';
import { BookEntry, BusinessProfile } from '../../types';
import { AssistantAnswer, askAssistant } from '../../services/assistantClient';
import { EntryDraft } from '../../services/assistantTools';

interface AssistantTabProps {
  entries: BookEntry[];
  profile: BusinessProfile;
  onOpenDraft: (draft: EntryDraft) => void;
}
type Message = { question: string; answer?: AssistantAnswer; error?: string };

const EXAMPLES = [
  'Năm nay tôi ước tính phải nộp bao nhiêu thuế?',
  'Chứng từ kế toán phải lưu mấy năm?',
  'Tháng nào chi nhiều nhất trong năm nay?',
  'Hôm nay mua 20 thùng ly giấy hết 1.280.000 đ tiền mặt, ghi giúp tôi',
];
const TOOL_LABELS: Record<string, string> = {
  get_ledger_summary: 'tổng hợp sổ',
  find_entries: 'danh sách chứng từ',
  estimate_tax: 'bộ tính thuế',
};
const money = (n: number) => `${n.toLocaleString('vi-VN')} đ`;
const localIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Chỉ hỗ trợ chữ đậm và gạch đầu dòng; nội dung luôn là văn bản, không chèn HTML. */
function AnswerText({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-800">
      {text.split('\n').filter((line) => line.trim()).map((line, i) => {
        const bullet = /^\s*[-*•]\s+/.test(line);
        const parts = line.replace(/^\s*[-*•]\s+/, '').replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1$2').split(/\*\*(.+?)\*\*/g);
        return (
          <p key={i} className={bullet ? 'pl-4 relative before:content-["•"] before:absolute before:left-0.5' : ''}>
            {parts.map((part, j) => (j % 2 ? <strong key={j}>{part}</strong> : part))}
          </p>
        );
      })}
    </div>
  );
}

export const AssistantTab: React.FC<AssistantTabProps> = ({ entries, profile, onOpenDraft }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const history = useRef<Content[]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length > 0) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages]);

  const ask = async (question: string) => {
    if (!question.trim() || isBusy) return;
    setInput('');
    setIsBusy(true);
    setMessages((prev) => [...prev, { question }]);
    const settle = (update: Partial<Message>) => setMessages((prev) => prev.map((m, i) => (i === prev.length - 1 ? { ...m, ...update } : m)));
    try {
      const { answer, history: next } = await askAssistant(question.trim(), history.current, { entries, profile }, localIso(new Date()));
      history.current = next;
      settle({ answer });
    } catch (err: any) {
      // Câu lỗi không đưa vào lịch sử nên hỏi lại được ngay.
      settle({ error: err.message });
    } finally {
      setIsBusy(false);
    }
  };

  const reset = () => {
    history.current = [];
    setMessages([]);
  };

  return (
    <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col min-h-[560px]">
      <div className="flex items-start justify-between gap-4 p-5 sm:p-6 border-b border-slate-100">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Hỏi về sổ và quy định thuế</h1>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Câu hỏi và số liệu liên quan được gửi tới Google Gemini. Trợ lý có thể sai, hãy mở nguồn để đối chiếu.
          </p>
        </div>
        {messages.length > 0 && (
          <button onClick={reset} disabled={isBusy} className="shrink-0 flex items-center gap-1.5 text-xs font-semibold text-[#0B5AA7] hover:underline cursor-pointer disabled:opacity-50">
            <RotateCcw className="w-3.5 h-3.5" /> Cuộc mới
          </button>
        )}
      </div>

      <div className="flex-1 p-5 sm:p-6 space-y-6" aria-live="polite">
        {messages.length === 0 && (
          <ul className="divide-y divide-slate-100 border-y border-slate-100">
            {EXAMPLES.map((example) => (
              <li key={example}>
                <button onClick={() => ask(example)} className="w-full text-left py-3 text-sm text-slate-700 hover:text-[#0B5AA7] flex items-center justify-between gap-3 cursor-pointer">
                  {example}
                  <ArrowRight className="w-4 h-4 shrink-0 text-slate-400" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {messages.map((m, i) => (
          <div key={i} className="space-y-3">
            <p className="ml-auto w-fit max-w-[85%] bg-[#0B5AA7] text-white text-sm rounded-2xl rounded-br-md px-4 py-2.5">{m.question}</p>
            {m.error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{m.error}</p>}
            {!m.answer && !m.error && (
              <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Đang tra cứu...</p>
            )}
            {m.answer && (
              <div className="space-y-3">
                <AnswerText text={m.answer.text} />
                {m.answer.drafts.map((d, j) => (
                  <div key={j} className="border border-amber-300 bg-amber-50 rounded-xl p-4 text-sm">
                    <p className="font-bold text-slate-900">Bản nháp, chưa ghi sổ</p>
                    <p className="text-slate-700 mt-1">
                      {d.transactionType}, {money(d.amount)}, ngày {d.transactionDate.split('-').reverse().join('/')}
                      {d.paymentMethod && `, ${d.paymentMethod.toLowerCase()}`}
                    </p>
                    <p className="text-slate-700">{d.description}{d.partnerName && ` (${d.partnerName})`}</p>
                    <button onClick={() => onOpenDraft(d)} className="mt-3 px-4 py-2 rounded-lg bg-[#0B5AA7] hover:bg-[#083B66] text-white text-xs font-bold cursor-pointer">
                      Mở để kiểm tra và ghi sổ
                    </button>
                  </div>
                ))}
                {m.answer.toolsUsed.some((t) => TOOL_LABELS[t]) && (
                  <p className="text-xs text-slate-500">Số liệu lấy từ: {m.answer.toolsUsed.map((t) => TOOL_LABELS[t]).filter(Boolean).join(', ')}.</p>
                )}
                {m.answer.citations.length > 0 && (
                  <ol className="text-xs text-slate-600 space-y-1.5 border-l-2 border-slate-200 pl-3">
                    {m.answer.citations.map((c, j) => (
                      <li key={c.id}>
                        <details>
                          <summary className="cursor-pointer hover:text-[#0B5AA7]">[{j + 1}] {c.source}, {c.location}</summary>
                          <p className="whitespace-pre-line mt-1.5 leading-relaxed">{c.excerpt}</p>
                          <a href={c.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 mt-1.5 font-semibold text-[#0B5AA7] hover:underline">
                            Mở nguồn <ExternalLink className="w-3 h-3" />
                          </a>
                        </details>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="p-4 border-t border-slate-100 flex gap-2">
        <label htmlFor="assistant-input" className="sr-only">Câu hỏi</label>
        <input
          id="assistant-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={1000}
          autoComplete="off"
          placeholder="Hỏi về doanh thu, chi phí, thuế hoặc mẫu sổ"
          className="flex-1 min-w-0 p-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0B5AA7]"
        />
        <button type="submit" disabled={isBusy || !input.trim()} aria-label="Gửi" className="px-4 rounded-xl bg-[#0B5AA7] hover:bg-[#083B66] text-white disabled:opacity-40 cursor-pointer disabled:cursor-default">
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
