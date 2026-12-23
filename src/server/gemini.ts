import type { GoogleGenAI } from '@google/genai';

/**
 * USD cho 1 triệu token (vào, ra kể cả token suy luận), gói trả phí tiêu chuẩn.
 * Nguồn: https://aistudio.google.com/docs/pricing, xem ngày 24/12/2026.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  'gemini-3.8-flash': { input: 0.75, output: 3.75 }, // từ 01/01/2027 là 1,50 và 7,50
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-2.5-flash-lite': { input: 0.1, output: 0.4 },
};

export interface AiUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  attempts: number;
  /** null khi chưa có giá của mô hình trong bảng. */
  costUsd: number | null;
}

export function estimateCost(model: string, inputTokens: number, outputTokens: number): number | null {
  const price = PRICES[model];
  return price ? (inputTokens * price.input + outputTokens * price.output) / 1_000_000 : null;
}

export function isRetryable(error: any): boolean {
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return true;
  const status = Number(error?.status);
  return status === 429 || status === 500 || status === 503 || status === 504;
}

interface GenerateJsonOptions {
  ai: Pick<GoogleGenAI, 'models'>;
  model: string;
  parts: any[];
  schema: any;
  timeoutMs?: number;
  maxAttempts?: number;
  /** Chờ trước lần thử thứ n (n >= 1), tính bằng mili giây. */
  backoffMs?: (attempt: number) => number;
}

/** Gọi Gemini với đầu ra JSON theo schema, có giới hạn thời gian và thử lại khi lỗi tạm thời. */
export async function generateJson(options: GenerateJsonOptions): Promise<{ parsed: any; usage: AiUsage }> {
  const { ai, model, parts, schema, timeoutMs = 45_000, maxAttempts = 2, backoffMs = (n) => 1000 * 2 ** n } = options;

  for (let attempt = 1; ; attempt++) {
    const startedAt = Date.now();
    try {
      const response = await ai.models.generateContent({
        model,
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          abortSignal: AbortSignal.timeout(timeoutMs),
        },
      });
      if (!response.text) throw new Error('Gemini AI không trả về dữ liệu văn bản.');

      const meta = response.usageMetadata;
      const inputTokens = meta?.promptTokenCount ?? 0;
      const outputTokens = (meta?.candidatesTokenCount ?? 0) + (meta?.thoughtsTokenCount ?? 0);
      return {
        parsed: JSON.parse(response.text),
        usage: {
          model,
          inputTokens,
          outputTokens,
          latencyMs: Date.now() - startedAt,
          attempts: attempt,
          costUsd: estimateCost(model, inputTokens, outputTokens),
        },
      };
    } catch (error) {
      if (attempt >= maxAttempts || !isRetryable(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, backoffMs(attempt)));
    }
  }
}
