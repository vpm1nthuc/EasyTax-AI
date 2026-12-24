import type { Content, Part } from '@google/genai';
import type { AssistantTurn } from '../server/assistant';
import { getRefreshedIdToken } from '../lib/firebase';
import { EntryDraft, runLedgerTool, ToolContext } from './assistantTools';

export type AiAccess = 'off' | 'login' | 'open';

/** Bản tĩnh không có máy chủ nên mọi lỗi đều coi là không có AI. */
export async function getAiAccess(): Promise<AiAccess> {
  try {
    const res = await fetch('/api/health');
    const { ai } = await res.json();
    return ai === 'login' || ai === 'open' ? ai : 'off';
  } catch {
    return 'off';
  }
}

export interface AssistantAnswer {
  text: string;
  citations: AssistantTurn['citations'];
  drafts: EntryDraft[];
  /** Tên các công cụ đã chạy trên sổ, để người dùng biết con số lấy từ đâu. */
  toolsUsed: string[];
}

type Send = (body: unknown) => Promise<AssistantTurn>;

async function post(body: unknown): Promise<AssistantTurn> {
  const token = await getRefreshedIdToken();
  const res = await fetch('/api/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Không kết nối được trợ lý. Vui lòng thử lại.');
  return data;
}

const KEEP_QUESTIONS = 8;
const isQuestion = (c: Content) => c.role === 'user' && Boolean(c.parts?.some((p) => p.text));

/** Cắt bớt lịch sử ở đầu một câu hỏi để không tách rời lời gọi công cụ và kết quả của nó. */
export function trimHistory(history: Content[]): Content[] {
  const starts = history.flatMap((c, i) => (isQuestion(c) ? [i] : []));
  return starts.length > KEEP_QUESTIONS ? history.slice(starts[starts.length - KEEP_QUESTIONS]) : history;
}

/** Hỏi trợ lý. Công cụ tra sổ chạy ngay tại đây, chỉ kết quả của chúng được gửi đi. */
export async function askAssistant(question: string, history: Content[], context: ToolContext, today: string, send: Send = post) {
  let contents: Content[] = trimHistory([...history, { role: 'user', parts: [{ text: question }] }]);
  const drafts: EntryDraft[] = [];
  const toolsUsed: string[] = [];
  const { businessName, ownerFullName, taxCode } = context.profile;

  for (let round = 0; round < 6; round++) {
    const turn = await send({ contents, today, owner: { businessName, ownerFullName, taxCode } });
    contents = [...contents, ...turn.append];
    if (turn.clientCalls.length === 0) {
      const answer: AssistantAnswer = { text: turn.text, citations: turn.citations, drafts, toolsUsed: [...new Set(toolsUsed)] };
      return { answer, history: contents };
    }
    const responses: Part[] = turn.clientCalls.map(({ id, name, args }) => {
      const { result, draft } = runLedgerTool(name, args, context);
      if (draft) drafts.push(draft);
      toolsUsed.push(name);
      return { functionResponse: { id, name, response: result } };
    });
    contents.push({ role: 'user', parts: [...turn.serverResponses, ...responses] });
  }
  throw new Error('Trợ lý chưa trả lời được câu này. Hãy thử hỏi ngắn hơn.');
}
