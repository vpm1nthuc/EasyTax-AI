import { 
  collection, 
  doc, 
  getDoc, 
  getDocs,
  setDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  orderBy 
} from 'firebase/firestore';
import { db, getCurrentUserIdToken } from '../lib/firebase';
import { 
  BookEntry, 
  BusinessProfile, 
  InventoryItem, 
  InventoryMove, 
  ComboRecipe, 
  UserFeedback,
  ExportTemplate 
} from '../types';
import { 
  computeDocumentFingerprint, 
  validateConfirmedEntry,
  validateBusinessProfile,
  validateTaxCode
} from '../utils/validation';
import { BUILT_IN_TEMPLATES } from './excelExportService';

/**
 * Detects whether the app is running in AI Studio preview or production Cloud Run.
 */
export function getRuntimeEnvironment(): 'AI Studio Preview' | 'Production Cloud Run' {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || '';
    const isIframe = typeof window.self !== 'undefined' && typeof window.top !== 'undefined' && window.self !== window.top;
    if (host.includes('ais-dev') || host.includes('ais-pre') || host.includes('localhost') || host === '127.0.0.1' || isIframe) {
      return 'AI Studio Preview';
    }
    return 'Production Cloud Run';
  }
  return process.env.K_SERVICE ? 'Production Cloud Run' : 'AI Studio Preview';
}

export interface DiagnosticLogPayload {
  operation: string;
  durationMs?: number;
  errorCode?: string;
  environment: 'AI Studio Preview' | 'Production Cloud Run';
  status: 'start' | 'success' | 'failure';
}

/**
 * Diagnostic logger for development and debugging.
 * Logs only operation name, duration, Firebase error code, and runtime environment.
 * NEVER logs personal data (UID, tax code, business name, address, certificate, tokens, or uploaded data).
 */
export function logDiagnostic(
  operation: string,
  status: 'start' | 'success' | 'failure',
  details?: { durationMs?: number; errorCode?: string }
): DiagnosticLogPayload {
  const environment = getRuntimeEnvironment();
  const payload: DiagnosticLogPayload = {
    operation,
    status,
    environment,
    ...(details?.durationMs !== undefined ? { durationMs: details.durationMs } : {}),
    ...(details?.errorCode ? { errorCode: details.errorCode } : {}),
  };

  if (process.env.NODE_ENV !== 'test') {
    const durationText = details?.durationMs !== undefined ? ` [${details.durationMs}ms]` : '';
    const codeText = details?.errorCode ? ` [error: ${details.errorCode}]` : '';
    const message = `[KêDễ AI Diagnostic] [${environment}] ${operation} ${status.toUpperCase()}${durationText}${codeText}`;

    if (status === 'failure') {
      console.error(message);
    } else {
      console.log(message);
    }
  }

  return payload;
}

/**
 * Maps Firestore and network error codes to user-friendly Vietnamese explanations.
 * Detects and distinguishes deadline-exceeded, unavailable, permission-denied, and unauthenticated.
 */
export function mapFirestoreError(err: any, forceEnvironment?: 'AI Studio Preview' | 'Production Cloud Run'): string {
  const code = (err?.code || '').toString().toLowerCase();
  const message = (err?.message || '').toString();
  const env = forceEnvironment || (typeof window !== 'undefined' ? getRuntimeEnvironment() : 'Production Cloud Run');

  // 1. Deadline exceeded (Firestore query/write timed out)
  if (
    code === 'deadline-exceeded' || 
    message.includes('deadline-exceeded') || 
    message.includes('15 giây') ||
    code === 'timeout' ||
    message.toLowerCase().includes('timed out')
  ) {
    if (env === 'AI Studio Preview') {
      return 'Kết nối môi trường xem trước đang không ổn định. Vui lòng mở bản đã triển khai để thử lại.';
    }
    return 'Không thể kết nối Firestore trong 15 giây. Vui lòng kiểm tra mạng, tắt VPN/proxy nếu có, sau đó thử lại.';
  }

  // 2. Unavailable (network disconnected, offline, or backend service unavailable)
  if (
    code === 'unavailable' || 
    message.includes('unavailable') || 
    code === 'network-request-failed' ||
    message.toLowerCase().includes('client is offline') ||
    message.toLowerCase().includes('could not reach cloud firestore')
  ) {
    return 'Firestore hiện chưa thể kết nối. Vui lòng kiểm tra kết nối mạng và thử lại.';
  }

  // 3. Permission denied (insufficient privileges under firestore.rules)
  if (
    code === 'permission-denied' || 
    message.includes('permission-denied') || 
    message.includes('Missing or insufficient permissions')
  ) {
    return 'Bạn chưa có quyền lưu hồ sơ trên Firestore. Vui lòng kiểm tra Firestore Rules và tài khoản đăng nhập.';
  }

  // 4. Unauthenticated (no authenticated user or token expired)
  if (
    code === 'unauthenticated' || 
    message.includes('unauthenticated') || 
    code === 'auth/user-token-expired'
  ) {
    return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  }

  // 5. Failed precondition (e.g. database does not exist or index missing)
  if (code === 'failed-precondition' || message.includes('failed-precondition')) {
    return 'Firestore chưa được cấu hình đúng hoặc cơ sở dữ liệu chưa sẵn sàng.';
  }

  return message || 'Không thể lưu hồ sơ lên hệ thống. Vui lòng thử lại sau.';
}

/**
 * Wraps a promise in a bounded timeout
 */
export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 15000,
  timeoutMessage = 'Không thể kết nối Firestore trong 15 giây. Vui lòng kiểm tra mạng, tắt VPN/proxy nếu có, sau đó thử lại.'
): Promise<T> {
  let timer: any;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timer = setTimeout(() => {
      const err: any = new Error(timeoutMessage);
      err.code = 'deadline-exceeded';
      reject(err);
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export interface RealDashboardMetrics {
  totalDocumentsProcessed: number;
  confirmedEntries: number;
  draftEntries: number;
  totalRevenue: number;
  totalExpense: number;
  currentMonthRevenue: number;
  currentMonthExpense: number;
  currentMonthConfirmedCount: number;
  currentMonthDraftCount: number;
}

export const CURATED_PUBLIC_FEEDBACKS: UserFeedback[] = [
  {
    id: 'fb_pub_01',
    rating: 5,
    feedbackText: 'Trích xuất hóa đơn điện tử và phiếu chi rất chuẩn xác. Tự động gom dữ liệu vào mẫu S2a-HKD theo Thông tư 88. Rất tiện lợi cho hộ kinh doanh đồ uống của tôi!',
    category: 'Trích xuất chứng từ & Lập sổ',
    submittedAt: '15/08/2026',
  },
  {
    id: 'fb_pub_02',
    rating: 5,
    feedbackText: 'Tính năng xuất file Excel chuẩn mẫu biểu của Bộ Tài chính, đầy đủ công thức và thông tin hộ kinh doanh. Nộp số liệu báo cáo thuế nhanh hơn hẳn.',
    category: 'Xuất file Excel S2a-HKD',
    submittedAt: '22/08/2026',
  },
  {
    id: 'fb_pub_03',
    rating: 5,
    feedbackText: 'Giao diện thuần Việt, dễ hiểu, không bắt khai báo thông tin cá nhân nhạy cảm như CCCD hay tài khoản ngân hàng. Rất an tâm khi sử dụng.',
    category: 'Bảo mật & Quyền riêng tư',
    submittedAt: '28/08/2026',
  },
];

export class DataService {
  private userId: string | null = null;
  private activeUnsubscribers: Array<() => void> = [];

  /**
   * Set authenticated user UID.
   * Immediately clears any active listeners and stored user context.
   */
  public setAuthUser(uid: string | null) {
    if (this.userId !== uid) {
      this.unsubscribeAll();
      this.userId = uid;
    }
  }

  /**
   * Unsubscribes all active Firestore real-time listeners
   */
  public unsubscribeAll(): void {
    while (this.activeUnsubscribers.length > 0) {
      const unsub = this.activeUnsubscribers.pop();
      try {
        if (typeof unsub === 'function') {
          unsub();
        }
      } catch (err) {
        console.warn('Error unsubscribing listener:', err);
      }
    }
  }

  public getUserId(): string | null {
    return this.userId;
  }

  // --- Profile Operations (Server-Side Firebase Admin API) ---

  /**
   * TECHNICAL NOTE (TRANSPORT RESILIENCE):
   * Profile load and save operations have been migrated from direct client Firestore Web SDK
   * to authenticated backend REST APIs (/api/profile) powered by Firebase Admin SDK.
   * This completely eliminates browser transport failures (QUIC/WebSocket/deadline-exceeded) in AI Studio Preview.
   *
   * Real-time snapshot listeners for book entries, inventory items, and recipes are retained for active collaboration,
   * but should also be migrated to authenticated backend APIs if browser transport failures affect client listeners in preview environments.
   */

  /**
   * Loads the business profile strictly via authenticated backend REST API (GET /api/profile)
   * using Firebase Admin SDK on the server.
   * Returns null if no profile exists yet.
   */
  public async loadProfile(): Promise<BusinessProfile | null> {
    if (!this.userId) {
      return null;
    }

    const startTime = Date.now();
    try {
      const res = await this.fetchWithAuth('/api/profile', { method: 'GET' }, 12000);
      if (res.status === 401) {
        logDiagnostic('loadProfile', 'failure', { durationMs: Date.now() - startTime, errorCode: 'unauthenticated' });
        return null;
      }
      if (!res.ok) {
        logDiagnostic('loadProfile', 'failure', { durationMs: Date.now() - startTime, errorCode: `http-${res.status}` });
        return null;
      }

      const json = await res.json();
      logDiagnostic('loadProfile', 'success', { durationMs: Date.now() - startTime });
      return json.profile || null;
    } catch (e: any) {
      const durationMs = Date.now() - startTime;
      const errorCode = e?.name === 'AbortError' ? 'deadline-exceeded' : (e?.code || 'unknown');
      logDiagnostic('loadProfile', 'failure', { durationMs, errorCode });
      return null;
    }
  }

  /**
   * Saves or updates the business profile strictly via authenticated backend REST API (PUT /api/profile)
   * using Firebase Admin SDK on the server.
   * On ambiguous timeout, performs a single reconciliation GET /api/profile to verify if the profile
   * was already persisted before reporting deadline-exceeded.
   */
  public async saveProfile(profileData: Partial<BusinessProfile>): Promise<BusinessProfile> {
    if (!this.userId) {
      throw new Error('Vui lòng đăng nhập để lưu thông tin hộ kinh doanh.');
    }

    const validation = validateBusinessProfile(profileData);
    if (!validation.isValid || !validation.cleanedData) {
      const firstError = Object.values(validation.errors)[0] || 'Thông tin hộ kinh doanh chưa hợp lệ.';
      throw new Error(firstError);
    }

    const clean = validation.cleanedData;
    const startTime = Date.now();

    const payload: Record<string, any> = {
      businessName: clean.businessName,
      taxCode: clean.taxCode,
      ownerFullName: clean.ownerFullName,
      businessAddress: clean.businessAddress,
      industry: clean.industry,
    };

    if (clean.registrationNumber) {
      payload.registrationNumber = clean.registrationNumber;
    }
    if (clean.businessType) {
      payload.businessType = clean.businessType;
    }

    let isAmbiguousTimeout = false;
    let customErrorToThrow: any = null;

    try {
      const res = await this.fetchWithAuth(
        '/api/profile',
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
        15000
      );

      if (res.ok) {
        const json = await res.json();
        logDiagnostic('saveProfile', 'success', { durationMs: Date.now() - startTime });
        return json.profile as BusinessProfile;
      }

      const errorData = await res.json().catch(() => ({}));
      const errMsg = errorData.error || `Không thể lưu thông tin (Mã lỗi: ${res.status}).`;
      const err: any = new Error(errMsg);
      err.code = errorData.errorCode || `http-${res.status}`;
      err.status = res.status;

      if (res.status === 503 || err.code === 'deadline-exceeded') {
        isAmbiguousTimeout = true;
        customErrorToThrow = err;
      } else {
        logDiagnostic('saveProfile', 'failure', { durationMs: Date.now() - startTime, errorCode: err.code });
        throw err;
      }
    } catch (err: any) {
      if (err.status && err.status !== 503) {
        throw err;
      }
      isAmbiguousTimeout = true;
      customErrorToThrow = err;
    }

    // Step 6: After an ambiguous network timeout, call GET /api/profile once;
    // if the exact submitted profile was actually saved, treat it as success;
    // otherwise throw deadline-exceeded error so UI displays retry button.
    if (isAmbiguousTimeout) {
      try {
        const reconciliation = await this.loadProfile();
        if (
          reconciliation &&
          reconciliation.taxCode === clean.taxCode &&
          reconciliation.businessName === clean.businessName
        ) {
          logDiagnostic('saveProfile', 'success', { durationMs: Date.now() - startTime });
          return reconciliation;
        }
      } catch {
        // Reconciliation check did not confirm save, proceed to surface timeout
      }

      const durationMs = Date.now() - startTime;
      logDiagnostic('saveProfile', 'failure', { durationMs, errorCode: 'deadline-exceeded' });
      const timeoutErr: any = new Error(
        'Không thể kết nối đến máy chủ trong 15 giây. Vui lòng kiểm tra mạng và bấm Thử lại.'
      );
      timeoutErr.code = 'deadline-exceeded';
      throw timeoutErr;
    }

    throw customErrorToThrow || new Error('Không thể lưu thông tin.');
  }

  /**
   * Helper to perform authenticated HTTP requests with token auto-refresh on 401.
   */
  private async fetchWithAuth(
    url: string,
    options: RequestInit = {},
    timeoutMs = 15000
  ): Promise<Response> {
    const token = await getCurrentUserIdToken(false);
    if (!token) {
      throw new Error('Vui lòng đăng nhập để thực hiện thao tác.');
    }

    const doFetch = async (bearer: string): Promise<Response> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const headers = new Headers(options.headers || {});
        headers.set('Authorization', `Bearer ${bearer}`);
        if (!headers.has('Content-Type') && options.body) {
          headers.set('Content-Type', 'application/json');
        }
        return await fetch(url, {
          ...options,
          headers,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    let response = await doFetch(token);
    // Refresh token and retry exactly once only when the first response is 401
    if (response.status === 401) {
      const refreshedToken = await getCurrentUserIdToken(true);
      if (refreshedToken) {
        response = await doFetch(refreshedToken);
      }
    }

    return response;
  }

  // --- Book Entry Operations ---

  public async loadBookEntries(): Promise<BookEntry[]> {
    if (!this.userId || !db) {
      return [];
    }

    const startTime = Date.now();
    try {
      const entriesRef = collection(db, 'users', this.userId, 'bookEntries');
      const q = query(entriesRef, orderBy('transactionDate', 'desc'));
      const snap = await withTimeout(getDocs(q), 8000, 'loadBookEntries timeout');
      const list: BookEntry[] = [];
      snap.forEach((d) => list.push({ ...d.data(), id: d.id } as BookEntry));
      logDiagnostic('loadBookEntries', 'success', { durationMs: Date.now() - startTime });
      return list;
    } catch (err: any) {
      logDiagnostic('loadBookEntries', 'failure', {
        durationMs: Date.now() - startTime,
        errorCode: err?.code || 'unknown',
      });
      return [];
    }
  }

  public subscribeBookEntries(
    callback: (entries: BookEntry[]) => void,
    onError?: (err: any) => void
  ): () => void {
    if (!this.userId || !db) {
      callback([]);
      return () => {};
    }

    const entriesRef = collection(db, 'users', this.userId, 'bookEntries');
    const q = query(entriesRef, orderBy('transactionDate', 'desc'));

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: BookEntry[] = [];
        snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as BookEntry));
        callback(list);
      },
      (err) => {
        logDiagnostic('subscribeBookEntries', 'failure', { errorCode: err?.code || 'unknown' });
        if (onError) onError(err);
        else callback([]);
      }
    );

    this.activeUnsubscribers.push(unsub);
    return unsub;
  }

  public async checkDuplicateEntry(entry: {
    transactionDate: string;
    documentNumber: string;
    amount: number;
    description: string;
  }): Promise<{ isDuplicate: boolean; existingEntry?: BookEntry }> {
    if (!this.userId) {
      return { isDuplicate: false };
    }

    const entries = await this.loadBookEntries();
    const targetFp = await computeDocumentFingerprint(
      this.userId,
      entry.transactionDate,
      entry.documentNumber,
      entry.amount,
      entry.description
    );

    const match = entries.find(
      (e) => e.status === 'confirmed' && e.documentFingerprint === targetFp
    );
    return {
      isDuplicate: Boolean(match),
      existingEntry: match,
    };
  }

  public async saveBookEntry(entry: BookEntry): Promise<BookEntry> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để lưu chứng từ vào sổ.');
    }

    const isConfirmed = entry.status === 'confirmed';
    if (isConfirmed) {
      const validation = validateConfirmedEntry(entry);
      if (!validation.isValid) {
        throw new Error(validation.errors.join(' '));
      }
    }

    // Compute fingerprint for confirmed entries
    const fingerprint = await computeDocumentFingerprint(
      this.userId,
      entry.transactionDate,
      entry.documentNumber,
      entry.amount,
      entry.description
    );

    const savedEntry: BookEntry = {
      ...entry,
      documentFingerprint: fingerprint,
      updatedAt: new Date().toISOString(),
      createdAt: entry.createdAt || new Date().toISOString(),
    };

    const docRef = doc(db, 'users', this.userId, 'bookEntries', entry.id);
    await withTimeout(setDoc(docRef, savedEntry, { merge: true }), 15000);
    return savedEntry;
  }

  public async deleteBookEntry(entryId: string): Promise<void> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để xóa chứng từ.');
    }

    const docRef = doc(db, 'users', this.userId, 'bookEntries', entryId);
    await withTimeout(deleteDoc(docRef), 15000);
  }

  // --- Inventory & Combos ---

  public async loadInventory(): Promise<InventoryItem[]> {
    if (!this.userId || !db) {
      return [];
    }

    const startTime = Date.now();
    try {
      const invRef = collection(db, 'users', this.userId, 'inventoryItems');
      const snap = await withTimeout(getDocs(invRef), 8000, 'loadInventory timeout');
      const list: InventoryItem[] = [];
      snap.forEach((d) => list.push({ ...d.data(), id: d.id } as InventoryItem));
      logDiagnostic('loadInventory', 'success', { durationMs: Date.now() - startTime });
      return list;
    } catch (err: any) {
      logDiagnostic('loadInventory', 'failure', {
        durationMs: Date.now() - startTime,
        errorCode: err?.code || 'unknown',
      });
      return [];
    }
  }

  public subscribeInventory(
    callback: (items: InventoryItem[]) => void,
    onError?: (err: any) => void
  ): () => void {
    if (!this.userId || !db) {
      callback([]);
      return () => {};
    }

    const invRef = collection(db, 'users', this.userId, 'inventoryItems');
    const unsub = onSnapshot(
      invRef,
      (snapshot) => {
        const list: InventoryItem[] = [];
        snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as InventoryItem));
        callback(list);
      },
      (err) => {
        logDiagnostic('subscribeInventory', 'failure', { errorCode: err?.code || 'unknown' });
        if (onError) onError(err);
        else callback([]);
      }
    );

    this.activeUnsubscribers.push(unsub);
    return unsub;
  }

  public async saveInventoryItem(item: InventoryItem): Promise<InventoryItem> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để quản lý kho.');
    }

    const docRef = doc(db, 'users', this.userId, 'inventoryItems', item.id);
    await withTimeout(setDoc(docRef, { ...item, updatedAt: new Date().toISOString() }, { merge: true }), 15000);
    return item;
  }

  public async deleteInventoryItem(itemId: string): Promise<void> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để xóa vật liệu.');
    }
    const docRef = doc(db, 'users', this.userId, 'inventoryItems', itemId);
    await withTimeout(deleteDoc(docRef), 15000);
  }

  public async loadInventoryMoves(): Promise<InventoryMove[]> {
    if (!this.userId || !db) {
      return [];
    }

    const startTime = Date.now();
    try {
      const movesRef = collection(db, 'users', this.userId, 'inventoryMoves');
      const snap = await withTimeout(getDocs(movesRef), 8000, 'loadInventoryMoves timeout');
      const list: InventoryMove[] = [];
      snap.forEach((d) => list.push({ ...d.data(), id: d.id } as InventoryMove));
      logDiagnostic('loadInventoryMoves', 'success', { durationMs: Date.now() - startTime });
      return list;
    } catch (err: any) {
      logDiagnostic('loadInventoryMoves', 'failure', {
        durationMs: Date.now() - startTime,
        errorCode: err?.code || 'unknown',
      });
      return [];
    }
  }

  public subscribeInventoryMoves(
    callback: (moves: InventoryMove[]) => void,
    onError?: (err: any) => void
  ): () => void {
    if (!this.userId || !db) {
      callback([]);
      return () => {};
    }

    const movesRef = collection(db, 'users', this.userId, 'inventoryMoves');
    const unsub = onSnapshot(
      movesRef,
      (snapshot) => {
        const list: InventoryMove[] = [];
        snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as InventoryMove));
        callback(list);
      },
      (err) => {
        logDiagnostic('subscribeInventoryMoves', 'failure', { errorCode: err?.code || 'unknown' });
        if (onError) onError(err);
        else callback([]);
      }
    );

    this.activeUnsubscribers.push(unsub);
    return unsub;
  }

  public async addInventoryMove(move: InventoryMove): Promise<InventoryMove> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để ghi phiếu nhập/xuất kho.');
    }

    const docRef = doc(db, 'users', this.userId, 'inventoryMoves', move.id);
    await withTimeout(setDoc(docRef, { ...move, createdAt: new Date().toISOString() }), 15000);
    return move;
  }

  public async loadCombos(): Promise<ComboRecipe[]> {
    if (!this.userId || !db) {
      return [];
    }

    const startTime = Date.now();
    try {
      const combosRef = collection(db, 'users', this.userId, 'comboRecipes');
      const snap = await withTimeout(getDocs(combosRef), 8000, 'loadCombos timeout');
      const list: ComboRecipe[] = [];
      snap.forEach((d) => list.push({ ...d.data(), id: d.id } as ComboRecipe));
      logDiagnostic('loadCombos', 'success', { durationMs: Date.now() - startTime });
      return list;
    } catch (err: any) {
      logDiagnostic('loadCombos', 'failure', {
        durationMs: Date.now() - startTime,
        errorCode: err?.code || 'unknown',
      });
      return [];
    }
  }

  public subscribeCombos(
    callback: (combos: ComboRecipe[]) => void,
    onError?: (err: any) => void
  ): () => void {
    if (!this.userId || !db) {
      callback([]);
      return () => {};
    }

    const combosRef = collection(db, 'users', this.userId, 'comboRecipes');
    const unsub = onSnapshot(
      combosRef,
      (snapshot) => {
        const list: ComboRecipe[] = [];
        snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as ComboRecipe));
        callback(list);
      },
      (err) => {
        logDiagnostic('subscribeCombos', 'failure', { errorCode: err?.code || 'unknown' });
        if (onError) onError(err);
        else callback([]);
      }
    );

    this.activeUnsubscribers.push(unsub);
    return unsub;
  }

  public async saveCombo(combo: ComboRecipe): Promise<ComboRecipe> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để lưu công thức định mức.');
    }

    const docRef = doc(db, 'users', this.userId, 'comboRecipes', combo.id);
    await withTimeout(setDoc(docRef, { ...combo, updatedAt: new Date().toISOString() }, { merge: true }), 15000);
    return combo;
  }

  public async deleteCombo(comboId: string): Promise<void> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để xóa công thức.');
    }
    const docRef = doc(db, 'users', this.userId, 'comboRecipes', comboId);
    await withTimeout(deleteDoc(docRef), 15000);
  }

  public calculateCurrentStock(
    item: InventoryItem,
    moves: InventoryMove[]
  ): { currentStock: number; inTotal: number; outTotal: number; adjustmentTotal: number } {
    let inTotal = 0;
    let outTotal = 0;
    let adjustmentTotal = 0;

    moves
      .filter((m) => m.materialId === item.id)
      .forEach((m) => {
        if (m.type === 'in') inTotal += m.quantity;
        else if (m.type === 'out') outTotal += m.quantity;
        else if (m.type === 'adjustment') adjustmentTotal += m.quantity;
      });

    const currentStock = item.openingQuantity + inTotal - outTotal + adjustmentTotal;
    return { currentStock, inTotal, outTotal, adjustmentTotal };
  }

  // --- Real Metrics Operations ---
  public calculateDashboardMetrics(entries: BookEntry[]): RealDashboardMetrics {
    const now = new Date();
    const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let totalRevenue = 0;
    let totalExpense = 0;
    let confirmedCount = 0;
    let draftCount = 0;

    let currentMonthRevenue = 0;
    let currentMonthExpense = 0;
    let currentMonthConfirmedCount = 0;
    let currentMonthDraftCount = 0;

    for (const e of entries) {
      const isConfirmed = e.status === 'confirmed';
      const isCurrentMonth = (e.transactionDate || '').startsWith(currentMonthPrefix);

      if (isConfirmed) {
        confirmedCount++;
        if (e.transactionType === 'Doanh thu') {
          totalRevenue += e.amount;
        } else if (e.transactionType === 'Chi phí') {
          totalExpense += e.amount;
        }

        if (isCurrentMonth) {
          currentMonthConfirmedCount++;
          if (e.transactionType === 'Doanh thu') {
            currentMonthRevenue += e.amount;
          } else if (e.transactionType === 'Chi phí') {
            currentMonthExpense += e.amount;
          }
        }
      } else {
        draftCount++;
        if (isCurrentMonth) {
          currentMonthDraftCount++;
        }
      }
    }

    return {
      totalDocumentsProcessed: entries.length,
      confirmedEntries: confirmedCount,
      draftEntries: draftCount,
      totalRevenue,
      totalExpense,
      currentMonthRevenue,
      currentMonthExpense,
      currentMonthConfirmedCount,
      currentMonthDraftCount,
    };
  }

  // --- Feedback Operations ---
  public async submitFeedback(feedback: {
    rating: number;
    feedbackText: string;
    category?: string;
  }): Promise<UserFeedback> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập tài khoản Google để gửi đánh giá.');
    }

    const newFeedback: UserFeedback = {
      id: `fb_${Date.now()}`,
      rating: feedback.rating,
      feedbackText: feedback.feedbackText,
      category: feedback.category || 'Góp ý chung',
      submittedAt: new Date().toLocaleString('vi-VN'),
      createdAt: new Date().toISOString(),
    };

    const docRef = doc(db, 'users', this.userId, 'feedback', newFeedback.id);
    await setDoc(docRef, newFeedback);
    return newFeedback;
  }

  public async loadFeedbacks(): Promise<UserFeedback[]> {
    if (!this.userId || !db) {
      return [...CURATED_PUBLIC_FEEDBACKS];
    }

    const startTime = Date.now();
    try {
      const fbRef = collection(db, 'users', this.userId, 'feedback');
      const snap = await withTimeout(getDocs(fbRef), 8000, 'loadFeedbacks timeout');
      const userFeedbacks: UserFeedback[] = [];
      snap.forEach((d) => userFeedbacks.push({ ...d.data(), id: d.id } as UserFeedback));
      logDiagnostic('loadFeedbacks', 'success', { durationMs: Date.now() - startTime });
      return [...userFeedbacks, ...CURATED_PUBLIC_FEEDBACKS];
    } catch (err: any) {
      logDiagnostic('loadFeedbacks', 'failure', {
        durationMs: Date.now() - startTime,
        errorCode: err?.code || 'unknown',
      });
      return [...CURATED_PUBLIC_FEEDBACKS];
    }
  }

  // --- Export Templates ---
  public getTemplates(): ExportTemplate[] {
    return [...BUILT_IN_TEMPLATES];
  }
}

export const dataService = new DataService();
