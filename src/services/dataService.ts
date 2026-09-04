import { 
  collection, 
  doc, 
  getDoc, 
  setDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  orderBy 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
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

  // --- Profile Operations ---

  /**
   * Loads the business profile strictly from users/{uid}/profile/main.
   * Returns null if no profile exists yet. Never creates demo data automatically.
   */
  public async loadProfile(): Promise<BusinessProfile | null> {
    if (!this.userId || !db) {
      return null;
    }

    try {
      const docRef = doc(db, 'users', this.userId, 'profile', 'main');
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const raw = snap.data();
        const profile: BusinessProfile = {
          id: 'main',
          businessName: raw.businessName || raw.name || '',
          taxCode: raw.taxCode || '',
          ownerFullName: raw.ownerFullName || '',
          businessAddress: raw.businessAddress || raw.province || '',
          industry: raw.industry || '',
          registrationNumber: raw.registrationNumber || '',
          businessType: raw.businessType || undefined,
          name: raw.businessName || raw.name || '',
          province: raw.businessAddress || raw.province || '',
          createdAt: raw.createdAt,
          updatedAt: raw.updatedAt,
        };
        return profile;
      }
      return null;
    } catch (e) {
      console.error('Error loading profile from Firestore:', e);
      return null;
    }
  }

  /**
   * Saves or updates the business profile strictly at users/{uid}/profile/main.
   */
  public async saveProfile(profileData: Partial<BusinessProfile>): Promise<BusinessProfile> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để lưu thông tin hộ kinh doanh.');
    }

    const validation = validateBusinessProfile(profileData);
    if (!validation.isValid || !validation.cleanedData) {
      const firstError = Object.values(validation.errors)[0] || 'Thông tin hộ kinh doanh chưa hợp lệ.';
      throw new Error(firstError);
    }

    const clean = validation.cleanedData;
    const docRef = doc(db, 'users', this.userId, 'profile', 'main');

    // Check existing timestamps
    let existingCreatedAt = profileData.createdAt;
    if (!existingCreatedAt) {
      try {
        const snap = await getDoc(docRef);
        if (snap.exists()) {
          existingCreatedAt = snap.data().createdAt;
        }
      } catch (err) {
        // ignore
      }
    }

    const now = new Date().toISOString();
    const docToSave: Record<string, any> = {
      id: 'main',
      businessName: clean.businessName,
      taxCode: clean.taxCode,
      ownerFullName: clean.ownerFullName,
      businessAddress: clean.businessAddress,
      industry: clean.industry,
      updatedAt: now,
      createdAt: existingCreatedAt || now,
    };

    if (clean.registrationNumber) {
      docToSave.registrationNumber = clean.registrationNumber;
    }
    if (clean.businessType) {
      docToSave.businessType = clean.businessType;
    }

    // Set aliases for backwards compatibility with export templates
    docToSave.name = clean.businessName;
    docToSave.province = clean.businessAddress;

    await setDoc(docRef, docToSave);

    return {
      id: 'main',
      ...docToSave,
    } as BusinessProfile;
  }

  // --- Book Entry Operations ---

  public async loadBookEntries(): Promise<BookEntry[]> {
    if (!this.userId || !db) {
      return [];
    }

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([]);
      const entriesRef = collection(db, 'users', this.userId, 'bookEntries');
      const q = query(entriesRef, orderBy('transactionDate', 'desc'));
      
      const unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const list: BookEntry[] = [];
          snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as BookEntry));
          resolve(list);
        },
        (error) => {
          console.error('Error loading book entries:', error);
          resolve([]);
        }
      );
      this.activeUnsubscribers.push(unsubscribe);
    });
  }

  public subscribeBookEntries(callback: (entries: BookEntry[]) => void): () => void {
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
        console.error('Entries subscription error:', err);
        callback([]);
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
    await setDoc(docRef, savedEntry, { merge: true });
    return savedEntry;
  }

  public async deleteBookEntry(entryId: string): Promise<void> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để xóa chứng từ.');
    }

    const docRef = doc(db, 'users', this.userId, 'bookEntries', entryId);
    await deleteDoc(docRef);
  }

  // --- Inventory & Combos ---

  public async loadInventory(): Promise<InventoryItem[]> {
    if (!this.userId || !db) {
      return [];
    }

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([]);
      const invRef = collection(db, 'users', this.userId, 'inventoryItems');
      const unsub = onSnapshot(
        invRef,
        (snapshot) => {
          const list: InventoryItem[] = [];
          snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as InventoryItem));
          resolve(list);
        },
        () => resolve([])
      );
      this.activeUnsubscribers.push(unsub);
    });
  }

  public async saveInventoryItem(item: InventoryItem): Promise<InventoryItem> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để quản lý kho.');
    }

    const docRef = doc(db, 'users', this.userId, 'inventoryItems', item.id);
    await setDoc(docRef, { ...item, updatedAt: new Date().toISOString() }, { merge: true });
    return item;
  }

  public async deleteInventoryItem(itemId: string): Promise<void> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để xóa vật liệu.');
    }
    const docRef = doc(db, 'users', this.userId, 'inventoryItems', itemId);
    await deleteDoc(docRef);
  }

  public async loadInventoryMoves(): Promise<InventoryMove[]> {
    if (!this.userId || !db) {
      return [];
    }

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([]);
      const movesRef = collection(db, 'users', this.userId, 'inventoryMoves');
      const unsub = onSnapshot(
        movesRef,
        (snapshot) => {
          const list: InventoryMove[] = [];
          snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as InventoryMove));
          resolve(list);
        },
        () => resolve([])
      );
      this.activeUnsubscribers.push(unsub);
    });
  }

  public async addInventoryMove(move: InventoryMove): Promise<InventoryMove> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để ghi phiếu nhập/xuất kho.');
    }

    const docRef = doc(db, 'users', this.userId, 'inventoryMoves', move.id);
    await setDoc(docRef, { ...move, createdAt: new Date().toISOString() });
    return move;
  }

  public async loadCombos(): Promise<ComboRecipe[]> {
    if (!this.userId || !db) {
      return [];
    }

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([]);
      const combosRef = collection(db, 'users', this.userId, 'comboRecipes');
      const unsub = onSnapshot(
        combosRef,
        (snapshot) => {
          const list: ComboRecipe[] = [];
          snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as ComboRecipe));
          resolve(list);
        },
        () => resolve([])
      );
      this.activeUnsubscribers.push(unsub);
    });
  }

  public async saveCombo(combo: ComboRecipe): Promise<ComboRecipe> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để lưu công thức định mức.');
    }

    const docRef = doc(db, 'users', this.userId, 'comboRecipes', combo.id);
    await setDoc(docRef, { ...combo, updatedAt: new Date().toISOString() }, { merge: true });
    return combo;
  }

  public async deleteCombo(comboId: string): Promise<void> {
    if (!this.userId || !db) {
      throw new Error('Vui lòng đăng nhập để xóa công thức.');
    }
    const docRef = doc(db, 'users', this.userId, 'comboRecipes', comboId);
    await deleteDoc(docRef);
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

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([...CURATED_PUBLIC_FEEDBACKS]);
      const fbRef = collection(db, 'users', this.userId, 'feedback');
      const unsub = onSnapshot(
        fbRef,
        (snapshot) => {
          const userFeedbacks: UserFeedback[] = [];
          snapshot.forEach((d) => userFeedbacks.push({ ...d.data(), id: d.id } as UserFeedback));
          resolve([...userFeedbacks, ...CURATED_PUBLIC_FEEDBACKS]);
        },
        () => resolve([...CURATED_PUBLIC_FEEDBACKS])
      );
      this.activeUnsubscribers.push(unsub);
    });
  }

  // --- Export Templates ---
  public getTemplates(): ExportTemplate[] {
    return [...BUILT_IN_TEMPLATES];
  }
}

export const dataService = new DataService();
