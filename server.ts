import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { initializeApp, getApps, deleteApp, App, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { GoogleGenAI } from '@google/genai';
import {
  checkSupportedFileType,
  extractTextFromDocx,
  parseExcelTransactions,
  resolveDocumentMime,
} from './src/utils/documentParser';
import {
  buildExtractionParts,
  EXTRACTION_SCHEMA,
  LedgerOwner,
  normalizeExtraction,
  parseDeterministicAmount,
} from './src/server/extraction';
import { parseContents, runAssistant } from './src/server/assistant';
import { AiUsage, generateJson } from './src/server/gemini';
import { validateTaxCode } from './src/utils/validation';

export { parseDeterministicAmount };

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function resolveGeminiModel(): string {
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  // Chủ dự án không cho dùng gemini-3.7-flash
  return model === 'gemini-3.7-flash' ? DEFAULT_GEMINI_MODEL : model;
}

/** Một dòng JSON cho mỗi lần gọi AI để Cloud Logging lọc và cộng được. Không ghi nội dung chứng từ. */
function logAiCall(task: string, reqId: string, usage: AiUsage, extra: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ event: 'ai_call', task, reqId, ...usage, ...extra }));
}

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
// Mỗi loại việc có hạn mức riêng.
const userRateLimits = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_REQUESTS_PER_WINDOW = 5; // 5 requests

function checkRateLimit(uid: string, maxRequests = MAX_REQUESTS_PER_WINDOW): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const record = userRateLimits.get(uid);
  if (!record || now > record.resetTime) {
    userRateLimits.set(uid, { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }
  if (record.count >= maxRequests) {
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
app.get('/api/health', (req, res) => {
  const commitSha = process.env.COMMIT_SHA || process.env.GIT_COMMIT_SHA || process.env.K_REVISION || 'production-v1';
  const buildTime = process.env.BUILD_TIME || '2026-09-07T00:00:00.000Z';
  res.json({
    status: 'ok',
    appVersion: '1.0.0',
    commitSha,
    buildTime,
    // off: chưa có khóa, open: dùng AI không cần đăng nhập (chỉ khi chạy trên máy mình), login: phải đăng nhập
    ai: !process.env.GEMINI_API_KEY ? 'off' : isLocalAiAllowed(req) ? 'open' : 'login',
  });
});

/**
 * Cho phép thử AI trên máy cá nhân mà không cần dựng Firebase. Phải bật bằng ALLOW_LOCAL_AI,
 * chỉ nhận kết nối từ chính máy đó và không bao giờ có tác dụng ở production.
 */
function isLocalAiAllowed(req: express.Request): boolean {
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_LOCAL_AI !== 'true') return false;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '');
}

// ==================== FIREBASE ADMIN FIRESTORE & PROFILE API ====================

function resolveFirestoreDatabaseId(): string {
  const envVal = (process.env.FIREBASE_FIRESTORE_DATABASE_ID || '').trim();
  if (envVal && envVal !== 'default') {
    return envVal;
  }
  return '(default)';
}

let customAdminFirestore: any = null;
function setCustomAdminFirestoreForTesting(mockDb: any) {
  customAdminFirestore = mockDb;
}

function getAdminFirestore(): FirebaseFirestore.Firestore {
  if (customAdminFirestore) {
    return customAdminFirestore;
  }
  const adminApp = getFirebaseAuthAdmin();
  const databaseId = resolveFirestoreDatabaseId();
  return getFirestore(adminApp, databaseId);
}

let customTokenVerifier: ((token: string) => Promise<{ uid: string }>) | null = null;
function setCustomTokenVerifierForTesting(verifier: ((token: string) => Promise<{ uid: string }>) | null) {
  customTokenVerifier = verifier;
}

interface AuthenticatedRequest extends express.Request {
  verifiedUid?: string;
}

async function authenticateToken(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const reqId = crypto.randomUUID();
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      requestId: reqId,
      errorCode: 'unauthenticated',
      error: 'Yêu cầu mã xác thực đăng nhập (Bearer Token).',
    });
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token) {
    return res.status(401).json({
      success: false,
      requestId: reqId,
      errorCode: 'unauthenticated',
      error: 'Mã xác thực không được để trống.',
    });
  }

  try {
    let decodedUid: string;
    if (customTokenVerifier) {
      const decoded = await customTokenVerifier(token);
      if (!decoded || !decoded.uid) {
        throw new Error('INVALID_TOKEN');
      }
      decodedUid = decoded.uid;
    } else {
      const adminApp = getFirebaseAuthAdmin();
      const auth = getAuth(adminApp);
      const decoded = await auth.verifyIdToken(token);
      if (!decoded || !decoded.uid) {
        throw new Error('INVALID_TOKEN');
      }
      decodedUid = decoded.uid;
    }

    // UID obtained EXCLUSIVELY from decoded token, never client input
    req.verifiedUid = decodedUid;
    next();
  } catch (err: any) {
    const code = String(err?.code || '');
    const msg = String(err?.message || '');

    if (
      code === 'app/network-error' ||
      code === 'auth/network-request-failed' ||
      code === 'unavailable' ||
      msg.includes('ETIMEDOUT') ||
      msg.includes('ECONNREFUSED')
    ) {
      return res.status(503).json({
        success: false,
        requestId: reqId,
        errorCode: 'unavailable',
        error: 'Dịch vụ xác thực tạm thời không khả dụng. Vui lòng thử lại sau.',
      });
    }

    return res.status(401).json({
      success: false,
      requestId: reqId,
      errorCode: 'unauthenticated',
      error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
    });
  }
}

function normalizeProfileData(docId: string, rawData: Record<string, any>) {
  let createdAtStr: string | undefined = undefined;
  if (rawData.createdAt) {
    if (typeof rawData.createdAt.toDate === 'function') {
      createdAtStr = rawData.createdAt.toDate().toISOString();
    } else if (typeof rawData.createdAt === 'string') {
      createdAtStr = rawData.createdAt;
    }
  }

  let updatedAtStr: string | undefined = undefined;
  if (rawData.updatedAt) {
    if (typeof rawData.updatedAt.toDate === 'function') {
      updatedAtStr = rawData.updatedAt.toDate().toISOString();
    } else if (typeof rawData.updatedAt === 'string') {
      updatedAtStr = rawData.updatedAt;
    }
  }

  const businessName = String(rawData.businessName || rawData.name || '').trim();
  const taxCode = String(rawData.taxCode || '').trim();
  const ownerFullName = String(rawData.ownerFullName || '').trim();
  const businessAddress = String(rawData.businessAddress || rawData.province || '').trim();
  const industry = String(rawData.industry || '').trim();
  const registrationNumber = rawData.registrationNumber ? String(rawData.registrationNumber).trim() : undefined;
  const businessType = rawData.businessType && ['Bán hàng hóa', 'Dịch vụ', 'Sản xuất', 'Khác'].includes(rawData.businessType)
    ? rawData.businessType
    : undefined;

  return {
    id: docId || 'main',
    businessName,
    taxCode,
    ownerFullName,
    businessAddress,
    industry,
    ...(registrationNumber ? { registrationNumber } : {}),
    ...(businessType ? { businessType } : {}),
    name: businessName,
    province: businessAddress,
    ...(createdAtStr ? { createdAt: createdAtStr } : {}),
    ...(updatedAtStr ? { updatedAt: updatedAtStr } : {}),
  };
}

async function withDbTimeout<T>(promise: Promise<T>, timeoutMs = 8000): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err: any = new Error('DATABASE_DEADLINE_EXCEEDED');
      err.code = 'deadline-exceeded';
      reject(err);
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer!);
  }
}

// Safe diagnostic endpoint (no secrets, no credentials, no user PII)
app.get('/api/config-check', async (_req, res) => {
  const reqId = crypto.randomUUID();
  try {
    const projectId = resolveFirebaseAuthProjectId();
    if (!projectId) {
      return res.status(500).json({
        success: false,
        requestId: reqId,
        firebaseAdminInitialized: false,
        projectIdResolved: false,
        firestoreReachable: false,
        error: 'Mã dự án Firebase chưa được cấu hình.',
      });
    }

    const adminApp = getFirebaseAuthAdmin();
    const db = getAdminFirestore();
    const databaseId = resolveFirestoreDatabaseId();

    let firestoreReachable = false;
    try {
      const testTimeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT')), 4000)
      );
      await Promise.race([
        db.collection('_health').doc('ping').get(),
        testTimeout,
      ]);
      firestoreReachable = true;
    } catch {
      firestoreReachable = false;
    }

    return res.json({
      success: true,
      requestId: reqId,
      firebaseAdminInitialized: !!adminApp,
      projectIdResolved: true,
      firestoreReachable,
      databaseId,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      requestId: reqId,
      firebaseAdminInitialized: false,
      projectIdResolved: false,
      firestoreReachable: false,
      error: 'Lỗi kiểm tra cấu hình.',
    });
  }
});

// GET /api/profile
app.get('/api/profile', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const reqId = crypto.randomUUID();
  const startTime = Date.now();
  const verifiedUid = req.verifiedUid!;

  try {
    const db = getAdminFirestore();
    const docRef = db.collection('users').doc(verifiedUid).collection('profile').doc('main');
    const docSnap = await withDbTimeout(docRef.get(), 8000);

    const duration = Date.now() - startTime;
    console.log(`[Profile] ReqId: ${reqId} | Op: GET | Duration: ${duration}ms | Status: 200 | Exists: ${docSnap.exists}`);

    if (!docSnap.exists) {
      return res.status(200).json({
        success: true,
        profile: null,
      });
    }

    const normalized = normalizeProfileData('main', docSnap.data() || {});
    return res.status(200).json({
      success: true,
      profile: normalized,
    });
  } catch (err: any) {
    const duration = Date.now() - startTime;
    const code = err?.code || '';
    const msg = err?.message || '';

    if (code === 'deadline-exceeded' || msg.includes('DEADLINE_EXCEEDED') || msg.includes('DATABASE_DEADLINE_EXCEEDED') || msg.includes('timeout')) {
      console.warn(`[Profile] ReqId: ${reqId} | Op: GET | Duration: ${duration}ms | Status: 503 | Code: deadline-exceeded`);
      return res.status(503).json({
        success: false,
        requestId: reqId,
        errorCode: 'deadline-exceeded',
        error: 'Không thể kết nối đến cơ sở dữ liệu trong thời gian cho phép. Vui lòng thử lại.',
      });
    }

    if (code === 'permission-denied' || code === 7 || msg.includes('PERMISSION_DENIED')) {
      console.warn(`[Profile] ReqId: ${reqId} | Op: GET | Duration: ${duration}ms | Status: 403 | Code: permission-denied`);
      return res.status(403).json({
        success: false,
        requestId: reqId,
        errorCode: 'permission-denied',
        error: 'Từ chối quyền truy cập cơ sở dữ liệu.',
      });
    }

    if (code === 'unavailable' || code === 14 || msg.includes('UNAVAILABLE')) {
      console.warn(`[Profile] ReqId: ${reqId} | Op: GET | Duration: ${duration}ms | Status: 503 | Code: unavailable`);
      return res.status(503).json({
        success: false,
        requestId: reqId,
        errorCode: 'unavailable',
        error: 'Cơ sở dữ liệu tạm thời không khả dụng. Vui lòng thử lại sau.',
      });
    }

    console.error(`[Profile] ReqId: ${reqId} | Op: GET | Duration: ${duration}ms | Status: 500 | Code: internal`);
    return res.status(500).json({
      success: false,
      requestId: reqId,
      errorCode: 'unexpected-error',
      error: 'Đã xảy ra lỗi máy chủ khi truy vấn hồ sơ.',
    });
  }
});

const ALLOWED_PROFILE_KEYS = new Set([
  'businessName',
  'taxCode',
  'ownerFullName',
  'businessAddress',
  'industry',
  'registrationNumber',
  'businessType',
  'name',
  'province',
  'id',
  'uid',
]);

// PUT /api/profile
app.put('/api/profile', authenticateToken, async (req: AuthenticatedRequest, res) => {
  const reqId = crypto.randomUUID();
  const startTime = Date.now();
  const verifiedUid = req.verifiedUid!;

  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({
      success: false,
      requestId: reqId,
      errorCode: 'invalid_profile',
      error: 'Dữ liệu hồ sơ gửi lên không đúng định dạng JSON.',
    });
  }

  // 1. Reject unknown fields
  const bodyKeys = Object.keys(body);
  const unknownKey = bodyKeys.find((k) => !ALLOWED_PROFILE_KEYS.has(k));
  if (unknownKey) {
    return res.status(400).json({
      success: false,
      requestId: reqId,
      errorCode: 'invalid_profile',
      error: `Trường dữ liệu không hợp lệ: ${unknownKey}`,
    });
  }

  // 2. Normalize and validate businessName
  const rawBusinessName = body.businessName !== undefined ? body.businessName : body.name;
  const businessName = typeof rawBusinessName === 'string' ? rawBusinessName.trim() : '';
  if (!businessName || businessName.length < 2 || businessName.length > 250) {
    return res.status(400).json({
      success: false,
      requestId: reqId,
      errorCode: 'invalid_profile',
      error: 'Tên hộ kinh doanh phải từ 2 đến 250 ký tự.',
    });
  }

  // 3. Normalize and validate taxCode (10 or 13 digits)
  const rawTaxCode = typeof body.taxCode === 'string' ? body.taxCode.trim() : '';
  const taxCheck = validateTaxCode(rawTaxCode);
  if (!taxCheck.isValid) {
    return res.status(400).json({
      success: false,
      requestId: reqId,
      errorCode: 'invalid_profile',
      error: taxCheck.error || 'Mã số thuế phải có đúng 10 hoặc 13 chữ số.',
    });
  }
  const cleanTaxCode = taxCheck.normalized;

  // 4. Validate ownerFullName
  const ownerFullName = typeof body.ownerFullName === 'string' ? body.ownerFullName.trim() : '';
  if (!ownerFullName || ownerFullName.length > 200) {
    return res.status(400).json({
      success: false,
      requestId: reqId,
      errorCode: 'invalid_profile',
      error: 'Họ và tên chủ hộ/người đại diện không được để trống và không quá 200 ký tự.',
    });
  }

  // 5. Validate businessAddress
  const rawAddress = body.businessAddress !== undefined ? body.businessAddress : body.province;
  const businessAddress = typeof rawAddress === 'string' ? rawAddress.trim() : '';
  if (!businessAddress || businessAddress.length > 500) {
    return res.status(400).json({
      success: false,
      requestId: reqId,
      errorCode: 'invalid_profile',
      error: 'Địa chỉ kinh doanh không được để trống và không quá 500 ký tự.',
    });
  }

  // 6. Validate industry
  const industry = typeof body.industry === 'string' ? body.industry.trim() : '';
  if (!industry || industry.length > 300) {
    return res.status(400).json({
      success: false,
      requestId: reqId,
      errorCode: 'invalid_profile',
      error: 'Ngành nghề kinh doanh chính không được để trống và không quá 300 ký tự.',
    });
  }

  // 7. Optional registrationNumber
  const registrationNumber = typeof body.registrationNumber === 'string' && body.registrationNumber.trim()
    ? body.registrationNumber.trim()
    : undefined;

  // 8. businessType restricted to: 'Bán hàng hóa' | 'Dịch vụ' | 'Sản xuất' | 'Khác'
  let businessType: string | undefined = undefined;
  if (body.businessType !== undefined && body.businessType !== null && body.businessType !== '') {
    const rawType = typeof body.businessType === 'string' ? body.businessType.trim() : '';
    const VALID_TYPES = ['Bán hàng hóa', 'Dịch vụ', 'Sản xuất', 'Khác'];
    if (!VALID_TYPES.includes(rawType)) {
      return res.status(400).json({
        success: false,
        requestId: reqId,
        errorCode: 'invalid_profile',
        error: 'Loại hình kinh doanh phải là một trong: Bán hàng hóa, Dịch vụ, Sản xuất, Khác.',
      });
    }
    businessType = rawType;
  }

  try {
    const db = getAdminFirestore();
    const docRef = db.collection('users').doc(verifiedUid).collection('profile').doc('main');

    // Read existing doc to preserve createdAt
    const existingSnap = await withDbTimeout(docRef.get(), 8000);
    let existingCreatedAt: any = null;
    if (existingSnap.exists) {
      const existingData = existingSnap.data();
      existingCreatedAt = existingData?.createdAt || null;
    }

    const docToWrite: Record<string, any> = {
      id: 'main',
      businessName,
      taxCode: cleanTaxCode,
      ownerFullName,
      businessAddress,
      industry,
      name: businessName,
      province: businessAddress,
      updatedAt: FieldValue.serverTimestamp(),
      createdAt: existingCreatedAt || FieldValue.serverTimestamp(),
    };

    if (registrationNumber) {
      docToWrite.registrationNumber = registrationNumber;
    }
    if (businessType) {
      docToWrite.businessType = businessType;
    }

    // Write to Firestore with timeout
    await withDbTimeout(docRef.set(docToWrite, { merge: true }), 10000);

    // Read back after write confirms
    const savedSnap = await withDbTimeout(docRef.get(), 5000);
    const savedData = savedSnap.exists ? savedSnap.data()! : docToWrite;

    const normalized = normalizeProfileData('main', savedData);

    const duration = Date.now() - startTime;
    console.log(`[Profile] ReqId: ${reqId} | Op: PUT | Duration: ${duration}ms | Status: 200`);

    return res.status(200).json({
      success: true,
      profile: normalized,
    });
  } catch (err: any) {
    const duration = Date.now() - startTime;
    const code = err?.code || '';
    const msg = err?.message || '';

    if (code === 'deadline-exceeded' || msg.includes('DEADLINE_EXCEEDED') || msg.includes('DATABASE_DEADLINE_EXCEEDED') || msg.includes('timeout')) {
      console.warn(`[Profile] ReqId: ${reqId} | Op: PUT | Duration: ${duration}ms | Status: 503 | Code: deadline-exceeded`);
      return res.status(503).json({
        success: false,
        requestId: reqId,
        errorCode: 'deadline-exceeded',
        error: 'Không thể kết nối đến cơ sở dữ liệu trong thời gian cho phép. Vui lòng thử lại.',
      });
    }

    if (code === 'permission-denied' || code === 7 || msg.includes('PERMISSION_DENIED')) {
      console.warn(`[Profile] ReqId: ${reqId} | Op: PUT | Duration: ${duration}ms | Status: 403 | Code: permission-denied`);
      return res.status(403).json({
        success: false,
        requestId: reqId,
        errorCode: 'permission-denied',
        error: 'Từ chối quyền lưu vào cơ sở dữ liệu.',
      });
    }

    if (code === 'unavailable' || code === 14 || msg.includes('UNAVAILABLE')) {
      console.warn(`[Profile] ReqId: ${reqId} | Op: PUT | Duration: ${duration}ms | Status: 503 | Code: unavailable`);
      return res.status(503).json({
        success: false,
        requestId: reqId,
        errorCode: 'unavailable',
        error: 'Cơ sở dữ liệu tạm thời không khả dụng. Vui lòng thử lại sau.',
      });
    }

    console.error(`[Profile] ReqId: ${reqId} | Op: PUT | Duration: ${duration}ms | Status: 500 | Code: internal`);
    return res.status(500).json({
      success: false,
      requestId: reqId,
      errorCode: 'unexpected-error',
      error: 'Đã xảy ra lỗi máy chủ khi lưu hồ sơ.',
    });
  }
});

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

/** Trả về UID đã xác thực; nếu không hợp lệ thì tự gửi lỗi và trả về null. */
async function verifyExtractionUser(req: express.Request, res: express.Response, reqId: string, startTime: number): Promise<string | null> {
  if (!req.headers.authorization && isLocalAiAllowed(req)) return 'local';
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const duration = Date.now() - startTime;
    console.warn(`[Auth] ReqId: ${reqId} | Duration: ${duration}ms | Status: 401 | Category: missing_token`);
    res.status(401).json({
      success: false,
      error: 'Vui lòng đăng nhập để xử lý chứng từ thật.',
    });
    return null;
  }

  const idToken = authHeader.split('Bearer ')[1]?.trim();
  if (!idToken) {
    const duration = Date.now() - startTime;
    console.warn(`[Auth] ReqId: ${reqId} | Duration: ${duration}ms | Status: 401 | Category: missing_token`);
    res.status(401).json({
      success: false,
      error: 'Vui lòng đăng nhập để xử lý chứng từ thật.',
    });
    return null;
  }

  try {
    const adminApp = getFirebaseAuthAdmin();
    const auth = getAuth(adminApp);
    const decodedToken = await auth.verifyIdToken(idToken);
    return decodedToken.uid;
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
      res.status(500).json({
        success: false,
        error: msg.includes('FIREBASE_CONFIG_MISMATCH')
          ? 'Lỗi cấu hình hệ thống: Mã dự án xác thực và mã dự án giao diện không đồng nhất. Vui lòng kiểm tra lại cấu hình.'
          : 'Lỗi cấu hình xác thực máy chủ. Vui lòng liên hệ quản trị viên để kiểm tra mã dự án.',
      });
      return null;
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
      res.status(503).json({
        success: false,
        error: 'Dịch vụ xác thực tạm thời không khả dụng. Vui lòng thử lại sau vài giây.',
      });
      return null;
    }

    // 401: Invalid, expired, revoked, or malformed token
    console.warn(`[Auth] ReqId: ${reqId} | Duration: ${duration}ms | Status: 401 | Category: invalid_token`);
    res.status(401).json({
      success: false,
      error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
    });
    return null;
  }
}

// Endpoint: Multimodal Document Extraction with Gemini & Security Hardening
app.post('/api/extract-document', async (req, res) => {
  const reqId = crypto.randomUUID();
  const startTime = Date.now();
  let mimeCategory = 'unknown';

  // 1. Mandatory Authentication Check
  const verifiedUid = await verifyExtractionUser(req, res, reqId, startTime);
  if (!verifiedUid) return;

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
    
    // 7. Gọi Gemini
    const model = resolveGeminiModel();
    const ai = new GoogleGenAI({ apiKey });
    const owner: LedgerOwner | undefined = req.body.owner && typeof req.body.owner === 'object' ? req.body.owner : undefined;
    const { parsed, usage } = await generateJson({
      ai,
      model,
      schema: EXTRACTION_SCHEMA,
      parts: buildExtractionParts(
        {
          text: normalizedTextContent || undefined,
          mimeType: resolveDocumentMime(fileMimeType, fileName),
          base64: base64Data?.replace(/^data:[^;]+;base64,/, ''),
        },
        owner
      ),
    });

    // 8. Chuẩn hóa và đối chiếu, không dùng AI
    const data = normalizeExtraction(parsed, owner);
    logAiCall('extract-document', reqId, usage, {
      category: mimeCategory,
      rows: data.candidates.length,
      warnings: data.candidates.reduce((sum, c) => sum + c.warnings.length, 0),
      needsReview: data.candidates.filter((c) => c.overallConfidence < 80).length,
    });

    return res.json({ success: true, data });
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

// Một câu hỏi có thể cần vài lượt gọi vì công cụ tra sổ chạy ở trình duyệt.
const ASSISTANT_REQUESTS_PER_WINDOW = 40;

// Endpoint: Trợ lý hỏi đáp quy định và sổ. Máy chủ không đọc hay lưu sổ của người dùng.
app.post(
  '/api/assistant',
  (req: AuthenticatedRequest, res, next) => {
    if (!req.headers.authorization && isLocalAiAllowed(req)) {
      req.verifiedUid = 'local';
      return next();
    }
    return authenticateToken(req, res, next);
  },
  async (req: AuthenticatedRequest, res) => {
    const reqId = crypto.randomUUID();
    const limit = checkRateLimit(`assistant:${req.verifiedUid}`, ASSISTANT_REQUESTS_PER_WINDOW);
    if (!limit.allowed) {
      res.setHeader('Retry-After', limit.retryAfterSeconds || 60);
      return res.status(429).json({ success: false, error: `Bạn hỏi hơi nhanh. Vui lòng thử lại sau ${limit.retryAfterSeconds} giây.` });
    }
    const contents = parseContents(req.body?.contents);
    const today = String(req.body?.today || '');
    if (!contents || !/^\d{4}-\d{2}-\d{2}$/.test(today)) {
      return res.status(400).json({ success: false, error: 'Nội dung hội thoại không hợp lệ hoặc quá dài. Hãy bắt đầu cuộc trò chuyện mới.' });
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(503).json({ success: false, error: 'Máy chủ chưa cấu hình trợ lý.' });

    try {
      const { usage, ...turn } = await runAssistant({
        ai: new GoogleGenAI({ apiKey }),
        model: resolveGeminiModel(),
        contents,
        today,
        owner: req.body?.owner && typeof req.body.owner === 'object' ? req.body.owner : undefined,
      });
      for (const u of usage) logAiCall('assistant', reqId, u, { citations: turn.citations.length, tools: turn.clientCalls.map((c) => c.name) });
      return res.json({ success: true, ...turn });
    } catch (error: any) {
      const busy = [429, 500, 503].includes(Number(error?.status));
      console.error(JSON.stringify({ event: 'ai_error', task: 'assistant', reqId, status: error?.status ?? null, name: error?.name }));
      return res.status(busy ? 503 : 500).json({
        success: false,
        error: busy ? 'Trợ lý đang quá tải. Vui lòng thử lại sau ít phút.' : 'Trợ lý chưa trả lời được câu này. Vui lòng thử lại.',
      });
    }
  }
);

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

    const certificateFields = ['businessName', 'taxCode', 'ownerFullName', 'businessAddress', 'industry', 'registrationNumber', 'businessType'];
    const { parsed, usage } = await generateJson({
      ai: new GoogleGenAI({ apiKey }),
      model: resolveGeminiModel(),
      schema: {
        type: 'OBJECT',
        properties: Object.fromEntries(certificateFields.map((field) => [field, { type: 'STRING' }])),
        required: ['businessName', 'taxCode', 'ownerFullName'],
      },
      parts: [{ inlineData: { data: cleanBase64, mimeType: mimeType || 'image/jpeg' } }, { text: prompt }],
    });
    logAiCall('extract-certificate', reqId, usage);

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
    // Chỉ nạp Vite khi phát triển: bản production không cài devDependencies.
    const { createServer: createViteServer } = await import('vite');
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
    console.log(`Ledgerstead Server running on http://0.0.0.0:${PORT}`);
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
  normalizeFirebaseProjectId,
  authenticateToken,
  resolveFirestoreDatabaseId,
  getAdminFirestore,
  setCustomAdminFirestoreForTesting,
  setCustomTokenVerifierForTesting,
  normalizeProfileData
};
