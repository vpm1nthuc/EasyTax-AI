import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { initializeApp, getApps, deleteApp, App, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  checkSupportedFileType,
  extractTextFromDocx,
  parseExcelTransactions,
  ExtractedCandidate,
} from './src/utils/documentParser';
import { parseBankDate } from './src/utils/validation';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const FIREBASE_AUTH_APP_NAME = 'kede-auth-verifier';

function normalizeFirebaseProjectId(val?: string): string | undefined {
  if (!val) return undefined;
  const cleaned = val.trim();
  return cleaned || undefined;
}

function resolveFirebaseAuthProjectId(): string | undefined {
  // Priority 1: GOOGLE_CLOUD_PROJECT (Default on Cloud Run / GCP)
  const gcpProject = normalizeFirebaseProjectId(process.env.GOOGLE_CLOUD_PROJECT);
  if (gcpProject) return gcpProject;

  // Priority 2: FIREBASE_PROJECT_ID
  const projectId = normalizeFirebaseProjectId(process.env.FIREBASE_PROJECT_ID);
  if (projectId) return projectId;

  // Priority 3: FIREBASE_AUTH_PROJECT_ID
  const authProjectId = normalizeFirebaseProjectId(process.env.FIREBASE_AUTH_PROJECT_ID);
  if (authProjectId) return authProjectId;

  // Optional fallback for local dev
  const viteProjectId = normalizeFirebaseProjectId(process.env.VITE_FIREBASE_PROJECT_ID);
  if (viteProjectId) return viteProjectId;

  return undefined;
}

function validateFirebaseProjectConfig(): { valid: boolean; error?: string } {
  const authProjectId = resolveFirebaseAuthProjectId();
  if (!authProjectId) {
    return {
      valid: false,
      error: 'Mã dự án Firebase chưa được cấu hình. Vui lòng thiết lập biến môi trường GOOGLE_CLOUD_PROJECT, FIREBASE_PROJECT_ID hoặc FIREBASE_AUTH_PROJECT_ID.',
    };
  }
  return { valid: true };
}

let firebaseAuthAdminApp: App | null = null;

function getFirebaseAuthAdmin(forceReset = false): App {
  const configValidation = validateFirebaseProjectConfig();
  if (!configValidation.valid) {
    throw new Error('FIREBASE_CONFIG_MISMATCH: ' + configValidation.error);
  }

  const projectId = resolveFirebaseAuthProjectId();
  if (!projectId) {
    throw new Error('PROJECT_ID_NOT_CONFIGURED');
  }

  if (forceReset) {
    firebaseAuthAdminApp = null;
  }

  const existingApp = getApps().find((a) => a.name === FIREBASE_AUTH_APP_NAME);
  if (existingApp) {
    if (!forceReset && existingApp.options.projectId === projectId) {
      firebaseAuthAdminApp = existingApp;
      return firebaseAuthAdminApp;
    }
    deleteApp(existingApp);
  }

  const appOptions: { projectId: string; credential?: any } = { projectId };
  try {
    appOptions.credential = applicationDefault();
  } catch {
    // In local development or testing environments without gcloud ADC, fall back without throwing
  }

  firebaseAuthAdminApp = initializeApp(appOptions, FIREBASE_AUTH_APP_NAME);

  return firebaseAuthAdminApp;
}

// Backwards-compatible alias for existing tests and callers
const getFirebaseAdmin = getFirebaseAuthAdmin;

// In-memory rate limiting mechanism (applied only after token verification)
// Conservative limit: 5 extraction requests per 5 minutes per verified user UID
const userRateLimits = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_REQUESTS_PER_WINDOW = 5; // 5 requests

function checkRateLimit(uid: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const record = userRateLimits.get(uid);
  if (!record || now > record.resetTime) {
    userRateLimits.set(uid, { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }
  if (record.count >= MAX_REQUESTS_PER_WINDOW) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((record.resetTime - now) / 1000),
    };
  }
  record.count += 1;
  return { allowed: true };
}

// Helper to determine safe MIME category for logging without leaking file names or details
function getSafeMimeCategory(mimeType?: string, fileName?: string): string {
  const m = (mimeType || '').toLowerCase();
  const n = (fileName || '').toLowerCase();
  if (m.includes('pdf') || n.endsWith('.pdf')) return 'pdf';
  if (m.includes('image') || /\.(jpg|jpeg|png|webp)$/i.test(n)) return 'image';
  if (m.includes('csv') || n.endsWith('.csv')) return 'csv';
  if (m.includes('word') || n.endsWith('.docx')) return 'docx';
  if (m.includes('spreadsheet') || m.includes('excel') || /\.(xlsx|xls)$/i.test(n)) return 'excel';
  if (m.includes('text') || m.includes('plain') || n.endsWith('.txt')) return 'text';
  return 'other';
}

// Middleware for parsing JSON with limit for document uploads
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Health check endpoint (public, no auth required, strictly no secrets/PII)
app.get('/api/health', (_req, res) => {
  const commitSha = process.env.COMMIT_SHA || process.env.GIT_COMMIT_SHA || process.env.K_REVISION || 'production-v1';
  const buildTime = process.env.BUILD_TIME || '2026-09-07T00:00:00.000Z';
  res.json({
    status: 'ok',
    appVersion: '1.0.0',
    commitSha,
    buildTime,
  });
});

// Deterministic Currency parser
export function parseDeterministicAmount(rawAmount: any): number {
  if (typeof rawAmount === 'number' && !isNaN(rawAmount)) {
    return Math.max(0, Math.round(rawAmount));
  }
  if (typeof rawAmount === 'string') {
    const cleanStr = rawAmount.replace(/[^\d.,]/g, '').trim();
    if (!cleanStr) return 0;

    // Both separators present (e.g. 5,600,000.50 or 5.600.000,50)
    if (cleanStr.includes('.') && cleanStr.includes(',')) {
      const lastDot = cleanStr.lastIndexOf('.');
      const lastComma = cleanStr.lastIndexOf(',');
      if (lastComma > lastDot) {
        const normalized = cleanStr.replace(/\./g, '').replace(',', '.');
        const parsed = parseFloat(normalized);
        return isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed));
      } else {
        const normalized = cleanStr.replace(/,/g, '');
        const parsed = parseFloat(normalized);
        return isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed));
      }
    }

    // Only dots
    if (cleanStr.includes('.')) {
      const parts = cleanStr.split('.');
      if (parts.length > 1 && parts.every((p, idx) => idx === 0 || p.length === 3)) {
        return parseInt(cleanStr.replace(/\./g, ''), 10) || 0;
      }
      const parsed = parseFloat(cleanStr);
      return isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed));
    }

    // Only commas
    if (cleanStr.includes(',')) {
      const parts = cleanStr.split(',');
      if (parts.length > 1 && parts.every((p, idx) => idx === 0 || p.length === 3)) {
        return parseInt(cleanStr.replace(/,/g, ''), 10) || 0;
      }
      const normalized = cleanStr.replace(',', '.');
      const parsed = parseFloat(normalized);
      return isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed));
    }

    const parsed = parseInt(cleanStr, 10);
    return isNaN(parsed) ? 0 : Math.max(0, parsed);
  }
  return 0;
}

// Deterministic Date sanitizer (YYYY-MM-DD)
export function sanitizeDate(rawDate: string | undefined | null): string {
  if (!rawDate || typeof rawDate !== 'string') {
    return '';
  }
  const trimmed = rawDate.trim();
  if (!trimmed) return '';

  const isValidCalendarDate = (y: number, m: number, d: number): boolean => {
    if (m < 1 || m > 12 || d < 1 || y < 1000) return false;
    const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (m === 2 && ((y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0))) {
      daysInMonth[1] = 29;
    }
    return d <= daysInMonth[m - 1];
  };

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    if (isValidCalendarDate(y, m, d)) {
      return trimmed;
    }
  }
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    const yNum = Number(year);
    const mNum = Number(month);
    const dNum = Number(day);
    if (isValidCalendarDate(yNum, mNum, dNum)) {
      return `${year}-${month}-${day}`;
    }
  }
  return '';
}

// Endpoint: Multimodal Document Extraction with Gemini & Security Hardening
app.post('/api/extract-document', async (req, res) => {
  const reqId = crypto.randomUUID();
  const startTime = Date.now();
  let mimeCategory = 'unknown';

  // 1. Mandatory Authentication Check
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const duration = Date.now() - startTime;
    console.warn(`[Auth] ReqId: ${reqId} | Duration: ${duration}ms | Status: 401 | Category: missing_token`);
    return res.status(401).json({
      success: false,
      error: 'Vui lòng đăng nhập để xử lý chứng từ thật.',
    });
  }

  const idToken = authHeader.split('Bearer ')[1]?.trim();
  if (!idToken) {
    const duration = Date.now() - startTime;
    console.warn(`[Auth] ReqId: ${reqId} | Duration: ${duration}ms | Status: 401 | Category: missing_token`);
    return res.status(401).json({
      success: false,
      error: 'Vui lòng đăng nhập để xử lý chứng từ thật.',
    });
  }

  let verifiedUid: string;
  try {
    const adminApp = getFirebaseAuthAdmin();
    const auth = getAuth(adminApp);
    const decodedToken = await auth.verifyIdToken(idToken);
    verifiedUid = decodedToken.uid;
  } catch (authError: any) {
    const duration = Date.now() - startTime;
    const msg = String(authError?.message || '');
    const code = String(authError?.code || '');

    // 500: Firebase Admin project configuration error
    if (
      msg.includes('FIREBASE_CONFIG_MISMATCH') ||
      msg.includes('PROJECT_ID_NOT_CONFIGURED') ||
      code === 'app/invalid-credential' ||
      code === 'app/invalid-project-id'
    ) {
      console.error(`[Auth] ReqId: ${reqId} | Duration: ${duration}ms | Status: 500 | Category: config_error`);
      return res.status(500).json({
        success: false,
        error: msg.includes('FIREBASE_CONFIG_MISMATCH')
          ? 'Lỗi cấu hình hệ thống: Mã dự án xác thực và mã dự án giao diện không đồng nhất. Vui lòng kiểm tra lại cấu hình.'
          : 'Lỗi cấu hình xác thực máy chủ. Vui lòng liên hệ quản trị viên để kiểm tra mã dự án.',
      });
    }

    // 503: Authentication verification temporarily unavailable
    if (
      code === 'app/network-error' ||
      code === 'auth/network-request-failed' ||
      code === 'unavailable' ||
      authError?.name === 'FetchError' ||
      msg.includes('ETIMEDOUT') ||
      msg.includes('ECONNREFUSED') ||
      msg.includes('ENOTFOUND') ||
      msg.includes('network')
    ) {
      console.error(`[Auth] ReqId: ${reqId} | Duration: ${duration}ms | Status: 503 | Category: service_unavailable`);
      return res.status(503).json({
        success: false,
        error: 'Dịch vụ xác thực tạm thời không khả dụng. Vui lòng thử lại sau vài giây.',
      });
    }

    // 401: Invalid, expired, revoked, or malformed token
    console.warn(`[Auth] ReqId: ${reqId} | Duration: ${duration}ms | Status: 401 | Category: invalid_token`);
    return res.status(401).json({
      success: false,
      error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
    });
  }

  // 2. Rate Limiting Protection (per verified user UID)
  const rateLimitStatus = checkRateLimit(verifiedUid);
  if (!rateLimitStatus.allowed) {
    const retryAfter = rateLimitStatus.retryAfterSeconds || 300;
    res.setHeader('Retry-After', retryAfter);
    return res.status(429).json({
      success: false,
      error: `Bạn đã đạt giới hạn yêu cầu (tối đa 5 lượt trích xuất trong 5 phút). Vui lòng thử lại sau ${retryAfter} giây.`,
    });
  }

  try {
    const { fileName, fileMimeType, base64Data, textContent, fileSize } = req.body;
    mimeCategory = getSafeMimeCategory(fileMimeType, fileName);

    // 3. Validation: File Existence
    if (!fileName || (!base64Data && !textContent)) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng cung cấp tệp chứng từ hợp lệ để phân tích.',
      });
    }

    // 4. Validation: File Size (10MB limit)
    const MAX_SIZE_BYTES = 10 * 1024 * 1024;
    let actualSizeBytes = 0;
    if (base64Data) {
      const padding = (base64Data.match(/=+$/) || [''])[0].length;
      actualSizeBytes = Math.floor((base64Data.length * 3) / 4) - padding;
    } else if (textContent) {
      actualSizeBytes = Buffer.byteLength(textContent, 'utf8');
    }

    if (actualSizeBytes > MAX_SIZE_BYTES || (fileSize && Number(fileSize) > MAX_SIZE_BYTES)) {
      return res.status(400).json({
        success: false,
        error: 'Dung lượng tệp vượt quá giới hạn cho phép (tối đa 10MB).',
      });
    }

    // 5. Validation: File Type (.DOC rejection & supported formats)
    const typeCheck = checkSupportedFileType(fileName);
    if (!typeCheck.supported) {
      return res.status(400).json({
        success: false,
        error: typeCheck.error,
      });
    }

    let fileBuffer: Buffer | null = null;
    if (base64Data) {
      const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');
      fileBuffer = Buffer.from(cleanBase64, 'base64');
    }

    let normalizedTextContent = textContent || '';

    // A. Deterministic Excel Handling (XLSX, XLS) without Gemini when possible
    if (fileBuffer && /\.(xlsx|xls)$/i.test(fileName)) {
      try {
        const excelResult = parseExcelTransactions(fileBuffer);
        if (excelResult.candidates.length > 0) {
          const first = excelResult.candidates[0];
          const duration = Date.now() - startTime;
          console.log(`[Extraction] ReqId: ${reqId} | Category: ${mimeCategory} | Duration: ${duration}ms | Status: 200 | Candidates: ${excelResult.candidates.length} | Confidence: ${first.overallConfidence}%`);
          return res.json({
            success: true,
            data: {
              statementMetadata: excelResult.statementMetadata,
              sourceSheetName: first.sourceSheetName,
              rowNumber: first.rowNumber,
              documentNumber: first.documentNumber,
              transactionDate: first.transactionDate,
              description: first.description,
              direction: first.direction,
              transactionType: first.transactionType,
              paymentMethod: first.paymentMethod,
              amount: first.amount,
              partnerName: first.partnerName,
              partnerTaxCode: first.partnerTaxCode,
              overallConfidence: first.overallConfidence,
              fieldConfidence: first.fieldConfidence,
              warnings: first.warnings,
              missingFields: first.missingFields,
              documentKind: excelResult.documentKind,
              transactions: excelResult.candidates,
              extractionWarnings: excelResult.warnings,
              totalCandidateCount: excelResult.totalCandidateCount,
              candidates: excelResult.candidates,
            },
          });
        } else {
          // If no headers recognized, pass normalized sheet content to Gemini
          normalizedTextContent = excelResult.normalizedText;
        }
      } catch (err: any) {
        console.error(`[Extraction] ReqId: ${reqId} | Excel parse error: ${err?.message}`);
      }
    }

    // B. DOCX Handling with Mammoth
    if (fileBuffer && /\.docx$/i.test(fileName)) {
      try {
        const docxResult = await extractTextFromDocx(fileBuffer);
        normalizedTextContent = docxResult.text;
      } catch (err: any) {
        return res.status(400).json({
          success: false,
          error: err.message || 'Không thể đọc nội dung tệp DOCX.',
        });
      }
    }

    // C. Deterministic CSV Handling
    if ((fileBuffer || normalizedTextContent) && /\.csv$/i.test(fileName)) {
      try {
        const csvBuf = fileBuffer || Buffer.from(normalizedTextContent, 'utf8');
        const csvResult = parseExcelTransactions(csvBuf);
        if (csvResult.candidates.length > 0 && csvResult.candidates.some(c => c.amount > 0 || c.description)) {
          const first = csvResult.candidates[0];
          const duration = Date.now() - startTime;
          console.log(`[Extraction] ReqId: ${reqId} | Category: ${mimeCategory} | Duration: ${duration}ms | Status: 200 | Candidates: ${csvResult.candidates.length} | Confidence: ${first.overallConfidence}%`);
          return res.json({
            success: true,
            data: {
              statementMetadata: csvResult.statementMetadata,
              sourceSheetName: first.sourceSheetName,
              rowNumber: first.rowNumber,
              documentNumber: first.documentNumber,
              transactionDate: first.transactionDate,
              description: first.description,
              direction: first.direction,
              transactionType: first.transactionType,
              paymentMethod: first.paymentMethod,
              amount: first.amount,
              partnerName: first.partnerName,
              partnerTaxCode: first.partnerTaxCode,
              overallConfidence: first.overallConfidence,
              fieldConfidence: first.fieldConfidence,
              warnings: first.warnings,
              missingFields: first.missingFields,
              documentKind: csvResult.documentKind,
              transactions: csvResult.candidates,
              extractionWarnings: csvResult.warnings,
              totalCandidateCount: csvResult.totalCandidateCount,
              candidates: csvResult.candidates,
            },
          });
        }
      } catch (err: any) {
        // Fallback to Gemini if deterministic parse is insufficient
      }
    }

    // 6. Validation: API Key & Model for Gemini interpretation
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        success: false,
        error: 'Chưa cấu hình khóa bảo mật GEMINI_API_KEY trên hệ thống máy chủ.',
      });
    }
    
    // Default to gemini-2.5-flash as recommended free-tier model
    let model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    if (model === 'gemini-3.7-flash') {
      // User explicitly forbade using gemini-3.7-flash
      model = 'gemini-2.5-flash';
    }

    // 7. Initialize Gemini SDK
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    // 8. Build Content Parts for Gemini
    const systemPrompt = `Bạn là trợ lý AI hỗ trợ trích xuất chứng từ kế toán cho hộ kinh doanh tại Việt Nam theo Thông tư 152/2025/TT-BTC.
Nhiệm vụ của bạn là nhận diện chính xác tài liệu và trích xuất dữ liệu kế toán vào JSON có cấu trúc.

1. PHÂN LOẠI TÀI LIỆU (documentKind):
- 'single_document': Một chứng từ kế toán đơn lẻ (hóa đơn GTGT, hóa đơn bán hàng, phiếu thu, phiếu chi, 1 giấy nộp tiền, 1 ủy nhiệm chi, 1 biên lai, 1 thông báo giao dịch).
- 'bank_statement': Bảng sao kê tài khoản ngân hàng, sổ phụ ngân hàng, hoặc bảng lịch sử giao dịch nhiều dòng.
- 'transaction_list': Bảng kê giao dịch nội bộ, danh sách hóa đơn, hoặc bảng kê bán hàng/mua hàng nhiều dòng khác.

2. THÔNG TIN SAO KÊ (statementMetadata):
Nếu là sao kê ngân hàng: trích xuất tên ngân hàng (bankName), số tài khoản (accountNumber), kỳ sao kê (statementPeriod) nếu có trên văn bản.

3. DANH SÁCH GIAO DỊCH (transactions):
- Với single_document: mảng transactions chứa đúng 1 phần tử là chứng từ đó.
- Với bank_statement hoặc transaction_list: mảng transactions chứa TẤT CẢ các dòng giao dịch thực tế trên tài liệu (tối đa 100 dòng), không bỏ sót bất kỳ dòng giao dịch nào. Bỏ qua các dòng tiêu đề ngân hàng, số dư đầu kỳ, số dư cuối kỳ, tổng phát sinh và chữ ký.

CHI TIẾT MỖI GIAO DỊCH:
- transactionDate: Ngày giao dịch hoặc ngày chứng từ, định dạng YYYY-MM-DD.
- documentNumber: Số chứng từ, số hóa đơn, hoặc mã giao dịch ngân hàng / số tham chiếu (Ref No, Trace No, Trans No).
- description: Nội dung diễn giải chi tiết của giao dịch.
- direction: 'credit' (tiền vào / ghi có / phát sinh có), 'debit' (tiền ra / ghi nợ / phát sinh nợ), hoặc 'unknown'.
- amount: Số tiền giao dịch dưới dạng SỐ NGUYÊN VND (luôn là số dương > 0).
- transactionType:
  + QUY TẮC BẮT BUỘC: Với sao kê ngân hàng, TUYỆT ĐỐI KHÔNG tự động coi mọi món Tiền vào là Doanh thu hay mọi món Tiền ra là Chi phí!
  + Chỉ điền 'Doanh thu' nếu diễn giải có bằng chứng rõ ràng (ví dụ: bán hàng, thu tiền bán hàng, tiền hàng, doanh thu, thanh toán đơn hàng).
  + Chỉ điền 'Chi phí' nếu diễn giải có bằng chứng rõ ràng (ví dụ: tiền điện, tiền nước, tiền mạng, tiền thuê, mua hàng, tiền hàng nhập, chi phí, nộp thuế, phí ngân hàng).
  + Nếu diễn giải chung chung, chuyển khoản cá nhân, mã giao dịch (ví dụ: 'MBVCB...', 'chuyển tiền', 'rút tiền ATM', v.v.), hãy ĐỂ CHUỖI RỖNG "" để người dùng tự phân loại.
- paymentMethod: Với sao kê ngân hàng hoặc ủy nhiệm chi, điền 'Chuyển khoản'. Nếu phiếu thu/chi ghi TM thì 'Tiền mặt'. Nếu không rõ để "".
- partnerName: Tên đối tác (người gửi / người nhận) nếu có. Nếu không có để chuỗi rỗng "".
- partnerTaxCode: Mã số thuế đối tác nếu có. Nếu không có để chuỗi rỗng "".
- overallConfidence: Điểm tin cậy 0-100.
- fieldConfidence: Điểm tin cậy 0-100 cho từng trường (transactionDate, documentNumber, description, transactionType, paymentMethod, amount, partnerName, partnerTaxCode).
- warnings: Danh sách cảnh báo tiếng Việt nếu có dấu hiệu mờ, thiếu thông tin hoặc số liệu cần đối chiếu.
- missingFields: Danh sách các trường dữ liệu bị thiếu hoặc cần người dùng xác nhận.

QUY TẮC BẮT BUỘC:
- Không được bỏ sót giao dịch trong bảng sao kê hoặc bảng kê.
- Không bịa đặt số liệu, mã số thuế, tên đối tác hay kết luận pháp lý ngoài tài liệu.`;

    const parts: any[] = [{ text: systemPrompt }];

    if (normalizedTextContent) {
      parts.push({ text: `Dữ liệu văn bản từ tệp chứng từ/DOCX/bảng tính:\n\n${normalizedTextContent}` });
    } else if (base64Data) {
      const mime = (fileMimeType || '').toLowerCase();
      let resolvedMime = mime;
      if (resolvedMime.includes('pdf')) resolvedMime = 'application/pdf';
      else if (resolvedMime.includes('png')) resolvedMime = 'image/png';
      else if (resolvedMime.includes('webp')) resolvedMime = 'image/webp';
      else if (resolvedMime.includes('csv') || resolvedMime.includes('plain')) resolvedMime = 'text/plain';
      else resolvedMime = 'image/jpeg';

      const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');

      parts.push({
        inlineData: {
          mimeType: resolvedMime,
          data: cleanBase64,
        },
      });
      parts.push({
        text: 'Hãy phân tích tệp chứng từ đính kèm và trích xuất dữ liệu kế toán vào JSON theo đúng schema đã hướng dẫn.',
      });
    }

    parts.push({ text: `First classify the file as single_document, bank_statement, or transaction_list. For a statement/list, return EVERY readable transaction row in transactions (maximum 100), never a summary row. A bank row uses credit when positive, otherwise debit, otherwise amount; paymentMethod is Chuyển khoản. Credit/debit direction alone never proves Doanh thu/Chi phí. Leave uncertain transactionType, partnerName, partnerTaxCode blank with low confidence and a warning. Preserve the ordinary one-document workflow by returning exactly one transaction for single_document.` });

    const fieldConfidenceSchema = {
      type: Type.OBJECT,
      properties: {
        transactionDate: { type: Type.INTEGER }, documentNumber: { type: Type.INTEGER },
        description: { type: Type.INTEGER }, transactionType: { type: Type.INTEGER },
        paymentMethod: { type: Type.INTEGER }, amount: { type: Type.INTEGER },
        partnerName: { type: Type.INTEGER }, partnerTaxCode: { type: Type.INTEGER },
      },
      required: ['transactionDate','documentNumber','description','transactionType','paymentMethod','amount','partnerName','partnerTaxCode'],
    };
    const transactionSchema = {
      type: Type.OBJECT,
      properties: {
        transactionDate: { type: Type.STRING, description: 'YYYY-MM-DD, or empty when ambiguous' },
        documentNumber: { type: Type.STRING }, description: { type: Type.STRING },
        transactionType: { type: Type.STRING, description: 'Doanh thu, Chi phí, or empty' },
        paymentMethod: { type: Type.STRING, description: 'Chuyển khoản, Tiền mặt, or empty' },
        amount: { type: Type.NUMBER }, incomingAmount: { type: Type.NUMBER }, outgoingAmount: { type: Type.NUMBER },
        partnerName: { type: Type.STRING }, partnerTaxCode: { type: Type.STRING },
        overallConfidence: { type: Type.INTEGER }, fieldConfidence: fieldConfidenceSchema,
        warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
        missingFields: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['transactionDate','documentNumber','description','transactionType','paymentMethod','amount','partnerName','partnerTaxCode','overallConfidence','fieldConfidence','warnings','missingFields'],
    };

    // 9. Request Structured Output via Gemini API
    const response = await ai.models.generateContent({
      model: model,
      contents: { parts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            documentKind: {
              type: Type.STRING,
              description: 'single_document, bank_statement, hoặc transaction_list',
            },
            statementMetadata: {
              type: Type.OBJECT,
              properties: {
                bankName: { type: Type.STRING },
                accountNumber: { type: Type.STRING },
                statementPeriod: { type: Type.STRING },
              },
            },
            warnings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            transactions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  transactionDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
                  documentNumber: { type: Type.STRING },
                  description: { type: Type.STRING },
                  direction: { type: Type.STRING, description: 'credit, debit, hoặc unknown' },
                  amount: { type: Type.NUMBER },
                  transactionType: { type: Type.STRING },
                  paymentMethod: { type: Type.STRING },
                  partnerName: { type: Type.STRING },
                  partnerTaxCode: { type: Type.STRING },
                  overallConfidence: { type: Type.INTEGER },
                  fieldConfidence: {
                    type: Type.OBJECT,
                    properties: {
                      transactionDate: { type: Type.INTEGER },
                      documentNumber: { type: Type.INTEGER },
                      description: { type: Type.INTEGER },
                      transactionType: { type: Type.INTEGER },
                      paymentMethod: { type: Type.INTEGER },
                      amount: { type: Type.INTEGER },
                      partnerName: { type: Type.INTEGER },
                      partnerTaxCode: { type: Type.INTEGER },
                    },
                  },
                  warnings: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  missingFields: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: [
                  'transactionDate',
                  'documentNumber',
                  'description',
                  'amount',
                  'transactionType',
                  'paymentMethod',
                  'overallConfidence',
                ],
              },
            },
          },
          required: ['documentKind', 'transactions'],
        },
      },
    });

    const rawJsonText = response.text;
    if (!rawJsonText) {
      throw new Error('Gemini AI không trả về dữ liệu văn bản.');
    }

    const parsedData = JSON.parse(rawJsonText);

    // 10. Deterministic Validation & Normalization
    const clampConf = (val: any, defaultVal = 0) => {
      if (val === null || val === undefined) return defaultVal;
      const num = Number(val);
      if (isNaN(num)) return defaultVal;
      return Math.min(100, Math.max(0, Math.round(num)));
    };

    const docKindRaw = String(parsedData.documentKind || '').toLowerCase();
    const isStatement = docKindRaw.includes('statement') || docKindRaw.includes('sao_ke') || docKindRaw.includes('bank');
    const isList = docKindRaw.includes('list') || docKindRaw.includes('bang_ke');
    const detectedKind = isStatement ? 'bank_statement' : isList ? 'transaction_list' : 'single_document';

    const rawTransactions = Array.isArray(parsedData.transactions) ? parsedData.transactions : [];
    const normalizedCandidates: ExtractedCandidate[] = [];

    for (let i = 0; i < rawTransactions.length; i++) {
      const item = rawTransactions[i];
      const rawDate = item.transactionDate;
      const dateParsed = parseBankDate(rawDate);
      const transactionDate = dateParsed.date;

      const amount = parseDeterministicAmount(item.amount);
      const rawDesc = String(item.description || '').trim();
      const rawDocNum = String(item.documentNumber || '').trim();

      let direction: 'credit' | 'debit' | 'unknown' = 'unknown';
      if (item.direction === 'credit' || item.direction === 'debit') {
        direction = item.direction;
      }

      let paymentMethod: '' | 'Chuyển khoản' | 'Tiền mặt' = '';
      let payConf = 30;
      if (detectedKind === 'bank_statement') {
        paymentMethod = 'Chuyển khoản';
        payConf = 95;
      } else if (item.paymentMethod === 'Chuyển khoản' || item.paymentMethod === 'Tiền mặt') {
        paymentMethod = item.paymentMethod;
        payConf = clampConf(item.fieldConfidence?.paymentMethod, 85);
      }

      let transactionType: '' | 'Doanh thu' | 'Chi phí' = '';
      let typeConf = 30;
      const dLower = rawDesc.toLowerCase();
      const isRev = /\b(bán hàng|thu tiền bán|tiền hàng|khách trả tiền|doanh thu|thanh toán đơn hàng|tiền cọc mua hàng|bán lẻ|bán buôn|doanh số|phí dịch vụ thu|thu phí dịch vụ)\b/i.test(dLower);
      const isExp = /\b(tiền điện|tiền nước|tiền mạng|tiền internet|tiền thuê|mua hàng|mua nguyên vật liệu|nhập hàng|chi phí|trả tiền hàng|thanh toán nhà cung cấp|tiền lương|lương nhân viên|phí dịch vụ ngân hàng|phí chuyển tiền|phí duy trì|phí sms|lãi vay|nộp thuế|thuế môn bài|tiền cước)\b/i.test(dLower);

      if (isRev && !isExp) {
        transactionType = 'Doanh thu';
        typeConf = 85;
      } else if (isExp && !isRev) {
        transactionType = 'Chi phí';
        typeConf = 85;
      } else if (item.transactionType === 'Doanh thu' && detectedKind === 'single_document') {
        transactionType = 'Doanh thu';
        typeConf = clampConf(item.fieldConfidence?.transactionType, 80);
      } else if (item.transactionType === 'Chi phí' && detectedKind === 'single_document') {
        transactionType = 'Chi phí';
        typeConf = clampConf(item.fieldConfidence?.transactionType, 80);
      } else {
        transactionType = '';
        typeConf = 30;
      }

      const warnings: string[] = Array.isArray(item.warnings) ? [...item.warnings] : [];
      const missingFields: string[] = Array.isArray(item.missingFields) ? [...item.missingFields] : [];

      if (dateParsed.isAmbiguous && dateParsed.warning && !warnings.includes(dateParsed.warning)) {
        warnings.push(dateParsed.warning);
      }
      if (!transactionDate && !missingFields.includes('Ngày giao dịch')) missingFields.push('Ngày giao dịch');
      if (!rawDocNum && !missingFields.includes('Số chứng từ / Mã giao dịch')) missingFields.push('Số chứng từ / Mã giao dịch');
      if (!rawDesc && !missingFields.includes('Nội dung diễn giải')) missingFields.push('Nội dung diễn giải');
      if (!transactionType && !missingFields.includes('Loại giao dịch (cần phân loại)')) missingFields.push('Loại giao dịch (cần phân loại)');
      if (!paymentMethod && !missingFields.includes('Hình thức thanh toán')) missingFields.push('Hình thức thanh toán');
      if (amount <= 0 && !warnings.some(w => w.includes('0 đ'))) warnings.push('Số tiền chưa được xác định hoặc bằng 0 đ.');

      const dateConf = transactionDate ? (dateParsed.isAmbiguous ? 70 : 95) : 20;
      const docConf = rawDocNum ? 90 : 30;
      const descConf = rawDesc ? 95 : 20;
      const amountConf = amount > 0 ? 98 : 10;
      const partnerConf = item.partnerName ? 85 : 40;
      const taxConf = item.partnerTaxCode ? 85 : 30;

      const fieldConfidence = {
        transactionDate: dateConf,
        documentNumber: docConf,
        description: descConf,
        transactionType: typeConf,
        paymentMethod: payConf,
        amount: amountConf,
        partnerName: partnerConf,
        partnerTaxCode: taxConf,
      };

      const overallConfidence = clampConf(
        item.overallConfidence,
        Math.round([dateConf, descConf, amountConf, typeConf, payConf].reduce((a, b) => a + b, 0) / 5)
      );

      normalizedCandidates.push({
        sourceSheetName: 'Sheet1',
        rowNumber: i + 1,
        documentNumber: rawDocNum,
        transactionDate: transactionDate || rawDate,
        description: rawDesc,
        direction,
        transactionType,
        paymentMethod,
        amount,
        partnerName: String(item.partnerName || '').trim(),
        partnerTaxCode: String(item.partnerTaxCode || '').trim(),
        overallConfidence,
        fieldConfidence,
        warnings,
        missingFields,
      });
    }

    // If no candidates were returned by Gemini, produce fallback candidate
    if (normalizedCandidates.length === 0) {
      normalizedCandidates.push({
        sourceSheetName: 'Sheet1',
        rowNumber: 1,
        documentNumber: '',
        transactionDate: '',
        description: '',
        direction: 'unknown',
        transactionType: '',
        paymentMethod: '',
        amount: 0,
        partnerName: '',
        partnerTaxCode: '',
        overallConfidence: 10,
        fieldConfidence: {
          transactionDate: 0,
          documentNumber: 0,
          description: 0,
          transactionType: 0,
          paymentMethod: 0,
          amount: 0,
          partnerName: 0,
          partnerTaxCode: 0,
        },
        warnings: ['Không tìm thấy thông tin giao dịch rõ ràng trên chứng từ.'],
        missingFields: ['Ngày giao dịch', 'Số tiền', 'Nội dung diễn giải'],
      });
    }

    const first = normalizedCandidates[0];
    const finalKind = normalizedCandidates.length > 1 && detectedKind === 'single_document' ? 'transaction_list' : detectedKind;

    const duration = Date.now() - startTime;
    console.log(`[Extraction] ReqId: ${reqId} | Category: ${mimeCategory} | Duration: ${duration}ms | Status: 200 | Candidates: ${normalizedCandidates.length} | Confidence: ${first.overallConfidence}%`);

    return res.json({
      success: true,
      data: {
        documentKind: finalKind,
        statementMetadata: parsedData.statementMetadata,
        sourceSheetName: first.sourceSheetName,
        rowNumber: first.rowNumber,
        transactionDate: first.transactionDate,
        documentNumber: first.documentNumber,
        description: first.description,
        direction: first.direction,
        transactionType: first.transactionType,
        paymentMethod: first.paymentMethod,
        amount: first.amount,
        partnerName: first.partnerName,
        partnerTaxCode: first.partnerTaxCode,
        overallConfidence: first.overallConfidence,
        fieldConfidence: first.fieldConfidence,
        warnings: [...(parsedData.warnings || []), ...(first.warnings || [])],
        missingFields: first.missingFields,
        candidates: normalizedCandidates,
      },
    });
  } catch (error: any) {
    const duration = Date.now() - startTime;
    console.error(`[Extraction] ReqId: ${reqId} | Category: ${mimeCategory} | Duration: ${duration}ms | Status: 500`);
    
    let errorMessage = 'Không thể trích xuất dữ liệu từ chứng từ. Vui lòng kiểm tra lại ảnh chụp hoặc tệp tải lên.';
    
    if (error.status === 429 || (error.message && error.message.includes('quota'))) {
      errorMessage = 'Đã vượt quá giới hạn sử dụng AI (Quota Exceeded). Vui lòng thử lại sau vài phút hoặc nhập tay.';
    } else if (error.status === 401 || error.status === 403 || (error.message && error.message.includes('API key'))) {
      errorMessage = 'Lỗi xác thực khóa bảo mật Gemini. Vui lòng kiểm tra lại cấu hình máy chủ.';
    } else if (error.status >= 500 || (error.message && error.message.includes('503'))) {
      errorMessage = 'Máy chủ AI hiện đang quá tải. Vui lòng thử lại sau vài phút.';
    }

    return res.status(500).json({
      success: false,
      error: errorMessage,
    });
  }
});

// Endpoint: Optional Convenience Extraction from Business Registration Certificate
app.post('/api/extract-certificate', async (req, res) => {
  const reqId = crypto.randomUUID();
  const startTime = Date.now();

  // 1. Mandatory Authentication Check
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'Vui lòng đăng nhập để sử dụng tính năng trích xuất giấy phép.',
    });
  }

  const idToken = authHeader.split('Bearer ')[1]?.trim();
  if (!idToken) {
    return res.status(401).json({
      success: false,
      error: 'Vui lòng đăng nhập để sử dụng tính năng trích xuất giấy phép.',
    });
  }

  try {
    const adminApp = getFirebaseAuthAdmin();
    const adminAuth = getAuth(adminApp);
    const decodedToken = await adminAuth.verifyIdToken(idToken);
    const uid = decodedToken.uid;

    const rateLimit = checkRateLimit(uid);
    if (!rateLimit.allowed) {
      return res.status(429).json({
        success: false,
        error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${rateLimit.retryAfterSeconds || 60} giây.`,
      });
    }

    const { base64Data, mimeType, fileName } = req.body;
    if (!base64Data) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng tải lên ảnh chụp hoặc tệp PDF Giấy chứng nhận đăng ký hộ kinh doanh.',
      });
    }

    const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');
    const actualSizeBytes = Buffer.byteLength(cleanBase64, 'base64');
    if (actualSizeBytes > 10 * 1024 * 1024) {
      return res.status(413).json({
        success: false,
        error: 'Dung lượng tệp vượt quá giới hạn cho phép (tối đa 10MB).',
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        success: false,
        error: 'Chưa cấu hình khóa bảo mật GEMINI_API_KEY trên hệ thống máy chủ.',
      });
    }

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = `Bạn là trợ lý AI đọc Giấy chứng nhận đăng ký hộ kinh doanh tại Việt Nam.
Hãy trích xuất thông tin thành JSON chuẩn:
{
  "businessName": "Tên hộ kinh doanh chính xác trên giấy tờ",
  "taxCode": "Mã số thuế hoặc Mã số hộ kinh doanh (10 hoặc 13 chữ số)",
  "ownerFullName": "Họ và tên người đại diện hoặc chủ hộ kinh doanh",
  "businessAddress": "Địa chỉ trụ sở / địa điểm kinh doanh",
  "industry": "Ngành nghề kinh doanh chính",
  "registrationNumber": "Số giấy chứng nhận đăng ký HKD (nếu có, không bắt buộc)",
  "businessType": "Một trong 4 giá trị: 'Bán hàng hóa' | 'Dịch vụ' | 'Sản xuất' | 'Khác'"
}
Quy tắc:
- Không suy diễn thông tin bị thiếu, nếu không có để chuỗi rỗng "".
- Không thu thập CCCD, ngày sinh, giới tính hay tài khoản ngân hàng.
- Chỉ trả về duy nhất khối JSON hợp lệ.`;

    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                data: cleanBase64,
                mimeType: mimeType || 'image/jpeg',
              },
            },
            {
              text: prompt,
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text || '';
    const parsed = JSON.parse(text);

    return res.json({
      success: true,
      data: {
        businessName: parsed.businessName || '',
        taxCode: parsed.taxCode || '',
        ownerFullName: parsed.ownerFullName || '',
        businessAddress: parsed.businessAddress || '',
        industry: parsed.industry || '',
        registrationNumber: parsed.registrationNumber || '',
        businessType: parsed.businessType || 'Bán hàng hóa',
      },
    });
  } catch (err: any) {
    const duration = Date.now() - startTime;
    console.error(`[Certificate] ReqId: ${reqId} | Category: certificate | Duration: ${duration}ms | Status: 500`);
    return res.status(500).json({
      success: false,
      error: 'Không thể đọc tự động tài liệu lúc này. Bạn vẫn có thể nhập hồ sơ thủ công.',
    });
  }
});

// Vite Middleware for development & static serve for production
async function startServer() {
  const configValidation = validateFirebaseProjectConfig();
  if (!configValidation.valid) {
    console.error(`[Cấu hình Firebase] CẢNH BÁO: ${configValidation.error}`);
  }

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, host: '0.0.0.0', hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KêDễ AI Server running on http://0.0.0.0:${PORT}`);
  });
}

// Start the server only if run directly
if (process.env.NODE_ENV !== 'test') {
  startServer();
}

export { 
  app, 
  checkRateLimit, 
  getFirebaseAuthAdmin, 
  getFirebaseAdmin, 
  resolveFirebaseAuthProjectId, 
  validateFirebaseProjectConfig,
  normalizeFirebaseProjectId
};
