import { 
  collection, 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  where,
  Firestore 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { 
  BookEntry, 
  BusinessProfile, 
  InventoryItem, 
  InventoryMove, 
  ComboRecipe, 
  ImpactMetrics, 
  UserFeedback,
  ExportTemplate 
} from '../types';
import { computeDocumentFingerprint, validateConfirmedEntry } from '../utils/validation';
import { BUILT_IN_TEMPLATES } from './excelExportService';

export const DEFAULT_DEMO_PROFILE: BusinessProfile = {
  name: 'Hộ kinh doanh Trà & Thảo Mộc Phúc An',
  taxCode: '0108923849',
  industry: 'Bán lẻ chè, trà thảo mộc, đồ uống nông sản đóng gói',
  province: 'Quận Cầu Giấy, TP. Hà Nội',
};

export const INITIAL_DEMO_ENTRIES: BookEntry[] = [
  {
    id: 'ent_demo_01',
    transactionDate: '2026-08-15',
    documentNumber: 'HDBR-00129',
    description: 'Bán lẻ 15 hộp Trà sen Tây Hồ thượng hạng cho khách hàng',
    transactionType: 'Doanh thu',
    paymentMethod: 'Chuyển khoản',
    amount: 2700000,
    partnerName: 'Nguyễn Văn Minh',
    partnerTaxCode: '',
    status: 'confirmed',
    source: 'sample',
  },
  {
    id: 'ent_demo_02',
    transactionDate: '2026-08-16',
    documentNumber: 'HĐ-NL-2026-88',
    description: 'Mua lá sen tươi và chè búp nguyên liệu chế biến',
    transactionType: 'Chi phí',
    paymentMethod: 'Chuyển khoản',
    amount: 1450000,
    partnerName: 'HTX Nông Nghiệp Sen Đầm Trị',
    partnerTaxCode: '0105829124',
    status: 'confirmed',
    source: 'sample',
  },
  {
    id: 'ent_demo_03',
    transactionDate: '2026-08-18',
    documentNumber: 'UNC-ACB-8821',
    description: 'Thanh toán tiền điện sản xuất và kho lạnh tháng 08',
    transactionType: 'Chi phí',
    paymentMethod: 'Chuyển khoản',
    amount: 860000,
    partnerName: 'Tổng Công ty Điện Lực Hà Nội',
    partnerTaxCode: '0100100417',
    status: 'confirmed',
    source: 'sample',
  },
  {
    id: 'ent_demo_04',
    transactionDate: '2026-08-20',
    documentNumber: 'BL-09312',
    description: 'Bán 05 Hộp Quà Trà Thảo Mộc Tết Trung Thu',
    transactionType: 'Doanh thu',
    paymentMethod: 'Tiền mặt',
    amount: 1750000,
    partnerName: 'Công ty CP Đầu Tư & Dịch Vụ An Bình',
    partnerTaxCode: '0106941298',
    status: 'confirmed',
    source: 'sample',
  },
  {
    id: 'ent_demo_05',
    transactionDate: '2026-08-22',
    documentNumber: 'CK-TECH-991',
    description: 'Khách hàng chuyển khoản tạm ứng hợp đồng quà tặng',
    transactionType: 'Doanh thu',
    paymentMethod: 'Chuyển khoản',
    amount: 3200000,
    partnerName: 'Trần Thị Thu Thảo',
    partnerTaxCode: '',
    status: 'draft',
    source: 'sample',
  },
];

export const INITIAL_DEMO_INVENTORY: InventoryItem[] = [
  {
    id: 'inv_01',
    name: 'Chè búp Tân Cương sấy khô',
    unit: 'Kg',
    openingQuantity: 80,
    minimumQuantity: 20,
  },
  {
    id: 'inv_02',
    name: 'Gạo sen Tây Hồ ướp hương',
    unit: 'Lạng (100g)',
    openingQuantity: 150,
    minimumQuantity: 30,
  },
  {
    id: 'inv_03',
    name: 'Hộp thiếc đựng trà cao cấp 200g',
    unit: 'Hộp',
    openingQuantity: 200,
    minimumQuantity: 50,
  },
  {
    id: 'inv_04',
    name: 'Túi hút chân không màng nhôm',
    unit: 'Cái',
    openingQuantity: 500,
    minimumQuantity: 100,
  },
];

export const INITIAL_DEMO_COMBOS: ComboRecipe[] = [
  {
    id: 'combo_01',
    name: 'Hộp Trà Sen Tây Hồ Thượng Hạng (200g)',
    sellingUnit: 'Hộp',
    materials: [
      { materialId: 'inv_01', name: 'Chè búp Tân Cương sấy khô', unit: 'Kg', quantityPerCombo: 0.2 },
      { materialId: 'inv_02', name: 'Gạo sen Tây Hồ ướp hương', unit: 'Lạng (100g)', quantityPerCombo: 1 },
      { materialId: 'inv_03', name: 'Hộp thiếc đựng trà cao cấp 200g', unit: 'Hộp', quantityPerCombo: 1 },
      { materialId: 'inv_04', name: 'Túi hút chân không màng nhôm', unit: 'Cái', quantityPerCombo: 1 },
    ],
  },
];

export const INITIAL_DEMO_FEEDBACKS: UserFeedback[] = [
  {
    id: 'fb_demo_01',
    rating: 5,
    feedbackText: 'Trích xuất hóa đơn và phiếu chi rất nhanh, tự động phân loại vào mẫu S2a-HKD đúng quy định Thông tư 88. Rất tiện lợi cho hộ kinh doanh!',
    category: 'Độ chính xác AI & Tốc độ',
    submittedAt: '2026-08-20 14:30',
  },
  {
    id: 'fb_demo_02',
    rating: 5,
    feedbackText: 'Tính năng xuất file Excel có sẵn công thức tính tổng và định dạng chuẩn in ấn. Xuất sổ gửi cơ quan thuế rất chuyên nghiệp.',
    category: 'Xuất file Excel / CSV',
    submittedAt: '2026-08-24 09:15',
  },
];

export class DataService {
  private userId: string | null = null;
  private isDemoMode = true;

  // Local state for Demo Mode
  private demoProfile: BusinessProfile = { ...DEFAULT_DEMO_PROFILE };
  private demoEntries: BookEntry[] = [...INITIAL_DEMO_ENTRIES];
  private demoInventory: InventoryItem[] = [...INITIAL_DEMO_INVENTORY];
  private demoMoves: InventoryMove[] = [];
  private demoCombos: ComboRecipe[] = [...INITIAL_DEMO_COMBOS];
  private demoFeedbacks: UserFeedback[] = [...INITIAL_DEMO_FEEDBACKS];
  private demoTemplates: ExportTemplate[] = [...BUILT_IN_TEMPLATES];

  public setAuthUser(uid: string | null) {
    this.userId = uid;
    this.isDemoMode = !uid;
  }

  public getIsDemo(): boolean {
    return this.isDemoMode;
  }

  // --- Profile Operations ---
  public async loadProfile(): Promise<BusinessProfile> {
    if (this.isDemoMode || !this.userId || !db) {
      return this.demoProfile;
    }

    try {
      const docRef = doc(db, 'users', this.userId, 'profile', 'main');
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return snap.data() as BusinessProfile;
      }
      // Initialize if empty
      const initialProfile = { ...DEFAULT_DEMO_PROFILE, id: 'main' };
      await setDoc(docRef, initialProfile);
      return initialProfile;
    } catch (e) {
      console.warn('Fallback to demo profile:', e);
      return this.demoProfile;
    }
  }

  public async saveProfile(profile: Partial<BusinessProfile>): Promise<BusinessProfile> {
    if (this.isDemoMode || !this.userId || !db) {
      this.demoProfile = { ...this.demoProfile, ...profile };
      return this.demoProfile;
    }

    const docRef = doc(db, 'users', this.userId, 'profile', 'main');
    const updated = {
      ...profile,
      updatedAt: new Date().toISOString(),
    };
    await setDoc(docRef, updated, { merge: true });
    return this.loadProfile();
  }

  // --- Book Entry Operations ---
  public async loadBookEntries(): Promise<BookEntry[]> {
    if (this.isDemoMode || !this.userId || !db) {
      return [...this.demoEntries];
    }

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([...this.demoEntries]);
      const entriesRef = collection(db, 'users', this.userId, 'bookEntries');
      onSnapshot(
        entriesRef,
        (snapshot) => {
          const list: BookEntry[] = [];
          snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as BookEntry));
          resolve(list);
        },
        (error) => {
          console.warn('Error loading entries, returning fallback:', error);
          resolve([...this.demoEntries]);
        }
      );
    });
  }

  public subscribeBookEntries(callback: (entries: BookEntry[]) => void): () => void {
    if (this.isDemoMode || !this.userId || !db) {
      callback([...this.demoEntries]);
      return () => {};
    }

    const entriesRef = collection(db, 'users', this.userId, 'bookEntries');
    return onSnapshot(
      entriesRef,
      (snapshot) => {
        const list: BookEntry[] = [];
        snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as BookEntry));
        callback(list);
      },
      (err) => {
        console.warn('Entries subscription error:', err);
        callback([...this.demoEntries]);
      }
    );
  }

  public async checkDuplicateEntry(entry: {
    transactionDate: string;
    documentNumber: string;
    amount: number;
    description: string;
  }): Promise<{ isDuplicate: boolean; existingEntry?: BookEntry }> {
    const entries = await this.loadBookEntries();
    const targetFp = await computeDocumentFingerprint(
      this.userId || 'demo',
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
    const isConfirmed = entry.status === 'confirmed';
    if (isConfirmed) {
      const validation = validateConfirmedEntry(entry);
      if (!validation.isValid) {
        throw new Error(validation.errors.join(' '));
      }
    }

    // Compute fingerprint for confirmed entries
    const fingerprint = await computeDocumentFingerprint(
      this.userId || 'demo',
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

    if (this.isDemoMode || !this.userId || !db) {
      const idx = this.demoEntries.findIndex((e) => e.id === entry.id);
      if (idx >= 0) {
        this.demoEntries[idx] = savedEntry;
      } else {
        this.demoEntries.unshift(savedEntry);
      }
      return savedEntry;
    }

    const docRef = doc(db, 'users', this.userId, 'bookEntries', entry.id);
    await setDoc(docRef, savedEntry, { merge: true });
    return savedEntry;
  }

  public async deleteBookEntry(entryId: string): Promise<void> {
    if (this.isDemoMode || !this.userId || !db) {
      this.demoEntries = this.demoEntries.filter((e) => e.id !== entryId);
      return;
    }

    const docRef = doc(db, 'users', this.userId, 'bookEntries', entryId);
    await deleteDoc(docRef);
  }

  // --- Inventory & Combos ---
  public async loadInventory(): Promise<InventoryItem[]> {
    if (this.isDemoMode || !this.userId || !db) {
      return [...this.demoInventory];
    }

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([...this.demoInventory]);
      const invRef = collection(db, 'users', this.userId, 'inventoryItems');
      onSnapshot(
        invRef,
        (snapshot) => {
          const list: InventoryItem[] = [];
          snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as InventoryItem));
          resolve(list);
        },
        () => resolve([...this.demoInventory])
      );
    });
  }

  public async saveInventoryItem(item: InventoryItem): Promise<InventoryItem> {
    if (this.isDemoMode || !this.userId || !db) {
      const idx = this.demoInventory.findIndex((i) => i.id === item.id);
      if (idx >= 0) {
        this.demoInventory[idx] = item;
      } else {
        this.demoInventory.push(item);
      }
      return item;
    }

    const docRef = doc(db, 'users', this.userId, 'inventoryItems', item.id);
    await setDoc(docRef, { ...item, updatedAt: new Date().toISOString() }, { merge: true });
    return item;
  }

  public async deleteInventoryItem(itemId: string): Promise<void> {
    if (this.isDemoMode || !this.userId || !db) {
      this.demoInventory = this.demoInventory.filter((i) => i.id !== itemId);
      return;
    }
    const docRef = doc(db, 'users', this.userId, 'inventoryItems', itemId);
    await deleteDoc(docRef);
  }

  public async loadInventoryMoves(): Promise<InventoryMove[]> {
    if (this.isDemoMode || !this.userId || !db) {
      return [...this.demoMoves];
    }

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([...this.demoMoves]);
      const movesRef = collection(db, 'users', this.userId, 'inventoryMoves');
      onSnapshot(
        movesRef,
        (snapshot) => {
          const list: InventoryMove[] = [];
          snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as InventoryMove));
          resolve(list);
        },
        () => resolve([...this.demoMoves])
      );
    });
  }

  public async addInventoryMove(move: InventoryMove): Promise<InventoryMove> {
    if (this.isDemoMode || !this.userId || !db) {
      this.demoMoves.push(move);
      return move;
    }

    const docRef = doc(db, 'users', this.userId, 'inventoryMoves', move.id);
    await setDoc(docRef, { ...move, createdAt: new Date().toISOString() });
    return move;
  }

  public async loadCombos(): Promise<ComboRecipe[]> {
    if (this.isDemoMode || !this.userId || !db) {
      return [...this.demoCombos];
    }

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([...this.demoCombos]);
      const combosRef = collection(db, 'users', this.userId, 'comboRecipes');
      onSnapshot(
        combosRef,
        (snapshot) => {
          const list: ComboRecipe[] = [];
          snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as ComboRecipe));
          resolve(list);
        },
        () => resolve([...this.demoCombos])
      );
    });
  }

  public async saveCombo(combo: ComboRecipe): Promise<ComboRecipe> {
    if (this.isDemoMode || !this.userId || !db) {
      const idx = this.demoCombos.findIndex((c) => c.id === combo.id);
      if (idx >= 0) {
        this.demoCombos[idx] = combo;
      } else {
        this.demoCombos.push(combo);
      }
      return combo;
    }

    const docRef = doc(db, 'users', this.userId, 'comboRecipes', combo.id);
    await setDoc(docRef, { ...combo, updatedAt: new Date().toISOString() }, { merge: true });
    return combo;
  }

  public async deleteCombo(comboId: string): Promise<void> {
    if (this.isDemoMode || !this.userId || !db) {
      this.demoCombos = this.demoCombos.filter((c) => c.id !== comboId);
      return;
    }
    const docRef = doc(db, 'users', this.userId, 'comboRecipes', comboId);
    await deleteDoc(docRef);
  }

  // Calculate deterministic stock for each inventory item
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

  // --- Metrics Operations ---
  public async getMetrics(): Promise<ImpactMetrics> {
    const entries = await this.loadBookEntries();
    const confirmedCount = entries.filter((e) => e.status === 'confirmed').length;
    const totalProcessed = entries.length;
    const minutesSaved = totalProcessed * 5; // average 5 mins saved per processed doc
    const estimatedCostSavedVND = confirmedCount * 35000; // estimated cost saving per verified entry
    const workflowCompletionRate = totalProcessed > 0 ? Math.round((confirmedCount / totalProcessed) * 100) : 100;

    return {
      totalDocumentsProcessed: totalProcessed,
      confirmedEntries: confirmedCount,
      minutesSaved,
      estimatedCostSavedVND,
      fieldsCorrected: Math.round(totalProcessed * 1.2),
      workflowCompletionRate,
    };
  }

  // --- Feedback Operations ---
  public async submitFeedback(feedback: {
    rating: number;
    feedbackText: string;
    category?: string;
  }): Promise<UserFeedback> {
    const newFeedback: UserFeedback = {
      id: `fb_${Date.now()}`,
      rating: feedback.rating,
      feedbackText: feedback.feedbackText,
      category: feedback.category || 'Góp ý chung',
      submittedAt: new Date().toLocaleString('vi-VN'),
      createdAt: new Date().toISOString(),
    };

    if (this.isDemoMode || !this.userId || !db) {
      this.demoFeedbacks.unshift(newFeedback);
      return newFeedback;
    }

    const docRef = doc(db, 'users', this.userId, 'feedback', newFeedback.id);
    await setDoc(docRef, newFeedback);
    return newFeedback;
  }

  public async loadFeedbacks(): Promise<UserFeedback[]> {
    if (this.isDemoMode || !this.userId || !db) {
      return [...this.demoFeedbacks];
    }

    return new Promise((resolve) => {
      if (!db || !this.userId) return resolve([...this.demoFeedbacks]);
      const fbRef = collection(db, 'users', this.userId, 'feedback');
      onSnapshot(
        fbRef,
        (snapshot) => {
          const list: UserFeedback[] = [];
          snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as UserFeedback));
          resolve(list.length > 0 ? list : [...this.demoFeedbacks]);
        },
        () => resolve([...this.demoFeedbacks])
      );
    });
  }

  // --- Export Templates ---
  public getTemplates(): ExportTemplate[] {
    return [...this.demoTemplates];
  }
}

export const dataService = new DataService();
