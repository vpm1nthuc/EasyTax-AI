import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  BookEntry,
  ImpactMetrics,
  ComboRecipe,
  InventoryMove,
  InventoryItem,
  BusinessProfile,
  NewInventoryMove,
  ComboRecipeInput,
  InventoryItemInput,
} from '../types';
import { auth } from '../lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  saveBookEntryFirestore,
  getBookEntriesFirestore,
  deleteBookEntryFirestore,
  generateFingerprint,
  getProfile,
  saveProfile as saveProfileFirestore,
  getComboRecipes,
  getInventoryMoves,
  getInventoryItemsFirestore,
  saveInventoryItemFirestore,
  archiveInventoryItemFirestore,
  deleteInventoryItemFirestore,
  saveInventoryMoveFirestore,
  deleteInventoryMoveFirestore,
  saveComboRecipe,
  deleteComboRecipeFirestore,
  getMetrics,
  saveMetrics,
} from '../services/firestoreRepository';

interface AppContextType {
  user: User | null;
  profile: BusinessProfile | null;
  books: BookEntry[];
  combos: ComboRecipe[];
  inventoryItems: InventoryItem[];
  inventoryMoves: InventoryMove[];
  addBookEntry: (
    entry: Omit<BookEntry, 'id' | 'createdAt' | 'updatedAt'>,
    inventoryMoves?: NewInventoryMove[],
    correctedFieldCount?: number
  ) => Promise<void>;
  deleteBookEntry: (id: string) => Promise<void>;
  addInventoryItem: (item: InventoryItemInput) => Promise<string>;
  archiveInventoryItem: (itemId: string, isArchived: boolean) => Promise<void>;
  deleteInventoryItem: (itemId: string) => Promise<void>;
  addInventoryMove: (move: NewInventoryMove) => Promise<string>;
  deleteInventoryMove: (moveId: string) => Promise<void>;
  addComboRecipe: (combo: ComboRecipeInput) => Promise<void>;
  deleteComboRecipe: (comboId: string) => Promise<void>;
  saveProfile: (profile: Omit<BusinessProfile, 'id'>) => Promise<void>;
  metrics: ImpactMetrics | null;
  updateMetrics: (newMetrics: Partial<ImpactMetrics>) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  authLoading: boolean;
  authError: string | null;
  storageMode: 'firestore' | 'local' | null;
  startLocalMode: () => void;
  signOutAndReturnToAuth: () => Promise<void>;
  showProfileModal: boolean;
  setShowProfileModal: (show: boolean) => void;
  refreshData: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [books, setBooks] = useState<BookEntry[]>([]);
  const [combos, setCombos] = useState<ComboRecipe[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryMoves, setInventoryMoves] = useState<InventoryMove[]>([]);
  const [metrics, setMetrics] = useState<ImpactMetrics | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');

  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [storageMode, setStorageMode] = useState<'firestore' | 'local' | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const calculateDeterministicMetrics = (entries: BookEntry[], existingFieldsCorrected = 0): ImpactMetrics => {
    const total = entries.length;
    const confirmed = entries.filter((e) => e.status === 'confirmed').length;
    const minutesSaved = confirmed * 3;
    const workflowCompletionRate = total === 0 ? 0 : Math.min(100, Math.round((confirmed / total) * 100));
    return {
      totalDocumentsProcessed: total,
      confirmedEntries: confirmed,
      minutesSaved,
      fieldsCorrected: existingFieldsCorrected,
      workflowCompletionRate,
    };
  };

  const loadDataFromFirestore = useCallback(async (userId: string) => {
    try {
      const [
        loadedProfile,
        entries,
        loadedItems,
        loadedCombos,
        loadedMoves,
        firestoreMetrics,
      ] = await Promise.all([
        getProfile(userId),
        getBookEntriesFirestore(userId),
        getInventoryItemsFirestore(userId),
        getComboRecipes(userId),
        getInventoryMoves(userId),
        getMetrics(userId),
      ]);

      const entriesList = entries || [];
      setProfile(loadedProfile);
      setBooks(entriesList);
      setInventoryItems(loadedItems || []);
      setCombos(loadedCombos || []);
      setInventoryMoves(loadedMoves || []);

      if (firestoreMetrics) {
        setMetrics(firestoreMetrics);
      } else {
        setMetrics(calculateDeterministicMetrics(entriesList, 0));
      }
    } catch (error: any) {
      console.error('Lỗi tải dữ liệu Firestore:', error);
      setAuthError('Không tải được dữ liệu từ máy chủ. Đang bật chế độ đệm dự phòng.');
    }
  }, []);

  const loadLocalData = () => {
    try {
      const savedProfile = localStorage.getItem('kedee_local_profile');
      if (savedProfile) {
        setProfile(JSON.parse(savedProfile));
      } else {
        setProfile({
          id: 'local-demo',
          name: 'Hộ kinh doanh Hoa Lan (Demo)',
          taxCode: '8312345678',
          industry: 'Bán lẻ hàng hóa',
          province: 'TP. Hồ Chí Minh',
        });
      }

      const savedBooksStr = localStorage.getItem('kedee_local_books');
      const loadedBooks: BookEntry[] = savedBooksStr ? JSON.parse(savedBooksStr) : [];
      setBooks(loadedBooks);

      const savedItems = localStorage.getItem('kedee_local_inventory_items');
      if (savedItems) setInventoryItems(JSON.parse(savedItems));

      const savedCombos = localStorage.getItem('kedee_local_combos');
      if (savedCombos) setCombos(JSON.parse(savedCombos));

      const savedMoves = localStorage.getItem('kedee_local_inventory_moves');
      if (savedMoves) setInventoryMoves(JSON.parse(savedMoves));

      const savedMetricsStr = localStorage.getItem('kedee_local_metrics');
      if (savedMetricsStr) {
        setMetrics(JSON.parse(savedMetricsStr));
      } else {
        setMetrics(calculateDeterministicMetrics(loadedBooks, 0));
      }
    } catch (e) {
      console.error('Lỗi đọc local storage:', e);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setAuthLoading(true);
      if (currentUser) {
        setUser(currentUser);
        setStorageMode('firestore');
        setAuthError(null);
        await loadDataFromFirestore(currentUser.uid);
      } else {
        setUser(null);
        // Only enter local demo mode after the user explicitly chooses it.
        // First-time visitors and signed-out users must see AuthScreen.
        setStorageMode((currentMode) =>
          currentMode === 'local' ? 'local' : null
        );
      }
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, [loadDataFromFirestore]);

  const refreshData = async () => {
    if (user) {
      await loadDataFromFirestore(user.uid);
    } else {
      loadLocalData();
    }
  };

  const startLocalMode = () => {
    setStorageMode('local');
    setAuthError(null);
    loadLocalData();
  };

  const signOutAndReturnToAuth = async () => {
    try {
      const { logout } = await import('../lib/firebase');
      await logout();
    } catch (e) {
      console.error('Lỗi khi đăng xuất:', e);
    }
    setUser(null);
    setStorageMode(null);
  };

  const saveProfile = async (newProfile: Omit<BusinessProfile, 'id'>) => {
    if (storageMode === 'firestore' && user) {
      await saveProfileFirestore(user.uid, newProfile);
      const updatedProfile = await getProfile(user.uid);
      setProfile(updatedProfile);
    } else {
      const localProfile = { id: 'local', ...newProfile };
      setProfile(localProfile);
      localStorage.setItem('kedee_local_profile', JSON.stringify(localProfile));
    }
    setShowProfileModal(false);
  };

  // ==================== SỔ KẾ TOÁN S1-HKD ====================

  const addBookEntry = async (
    entry: Omit<BookEntry, 'id' | 'createdAt' | 'updatedAt'>,
    newInventoryMoves?: NewInventoryMove[],
    correctedFieldCount = 0
  ) => {
    const fingerprint = await generateFingerprint(entry);
    const existingEntry = books.find(
      (b) => b.id === fingerprint || b.documentFingerprint === fingerprint
    );

    const isUpdate = !!existingEntry;
    const wasConfirmed = existingEntry?.status === 'confirmed';
    const isNowConfirmed = entry.status === 'confirmed';

    let isNewConfirmation = false;
    if (!isUpdate && isNowConfirmed) {
      isNewConfirmation = true;
    } else if (isUpdate && !wasConfirmed && isNowConfirmed) {
      isNewConfirmation = true;
    }

    if (storageMode === 'firestore' && user) {
      try {
        const id = await saveBookEntryFirestore(user.uid, entry, newInventoryMoves);
        const newEntry: BookEntry = {
          ...entry,
          id,
          createdAt: existingEntry ? existingEntry.createdAt : Date.now(),
          updatedAt: Date.now(),
          documentFingerprint: id,
        } as BookEntry;

        setBooks((prev) => {
          const idx = prev.findIndex((b) => b.id === id);
          if (idx !== -1) {
            const updated = [...prev];
            updated[idx] = newEntry;
            return updated;
          }
          return [newEntry, ...prev];
        });

        // Always reload updated inventory moves from Firestore
        const loadedMoves = await getInventoryMoves(user.uid);
        setInventoryMoves(loadedMoves || []);
      } catch (error: any) {
        throw new Error(error.message || 'Lỗi lưu dữ liệu lên máy chủ.');
      }
    } else {
      try {
        const hash = fingerprint;
        const newEntry: BookEntry = {
          ...entry,
          id: hash,
          createdAt: existingEntry ? existingEntry.createdAt : Date.now(),
          updatedAt: Date.now(),
          documentFingerprint: hash,
        } as BookEntry;

        let updatedBooks: BookEntry[];
        if (existingEntry) {
          updatedBooks = books.map((b) => (b.id === hash ? newEntry : b));
        } else {
          updatedBooks = [newEntry, ...books];
        }
        setBooks(updatedBooks);
        localStorage.setItem('kedee_local_books', JSON.stringify(updatedBooks));

        // In local mode, also record inventory moves if confirmed
        if (entry.status === 'confirmed' && newInventoryMoves && newInventoryMoves.length > 0) {
          const filteredExistingMoves = inventoryMoves.filter((m) => m.relatedDocumentId !== hash);
          const generatedMoves: InventoryMove[] = newInventoryMoves.map((m, idx) => ({
            id: `move-${Date.now()}-${idx}`,
            date: m.date,
            type: m.type,
            materialId: m.materialId,
            materialName: m.materialName,
            unit: m.unit,
            quantity: m.quantity,
            relatedDocumentId: hash,
            comboId: m.comboId,
            comboName: m.comboName,
            note: m.note,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }));
          const allMoves = [...generatedMoves, ...filteredExistingMoves];
          setInventoryMoves(allMoves);
          localStorage.setItem('kedee_local_inventory_moves', JSON.stringify(allMoves));
        }
      } catch (e: any) {
        throw new Error(e.message || 'Lỗi lưu dữ liệu cục bộ.');
      }
    }

    // Atomic deterministic metric update
    const currentTotal = metrics?.totalDocumentsProcessed ?? books.length;
    const currentConfirmed = metrics?.confirmedEntries ?? books.filter((b) => b.status === 'confirmed').length;
    const currentFieldsCorrected = metrics?.fieldsCorrected ?? 0;

    const newTotal = isUpdate ? currentTotal : currentTotal + 1;
    const newConfirmed = currentConfirmed + (isNewConfirmation ? 1 : 0);
    const newMinutesSaved = newConfirmed * 3;
    const newCompletionRate = newTotal === 0 ? 0 : Math.min(100, Math.round((newConfirmed / newTotal) * 100));
    const newFieldsCorrected = currentFieldsCorrected + correctedFieldCount;

    const newMetrics: ImpactMetrics = {
      totalDocumentsProcessed: newTotal,
      confirmedEntries: newConfirmed,
      minutesSaved: newMinutesSaved,
      fieldsCorrected: newFieldsCorrected,
      workflowCompletionRate: newCompletionRate,
    };

    setMetrics(newMetrics);

    if (storageMode === 'firestore' && user) {
      try {
        await saveMetrics(user.uid, newMetrics);
      } catch (e) {
        console.error('Không thể lưu metrics:', e);
      }
    } else {
      localStorage.setItem('kedee_local_metrics', JSON.stringify(newMetrics));
    }
  };

  const deleteBookEntry = async (id: string) => {
    const targetEntry = books.find((b) => b.id === id);
    const wasConfirmed = targetEntry?.status === 'confirmed';

    if (storageMode === 'firestore' && user) {
      await deleteBookEntryFirestore(user.uid, id);
      setBooks((prev) => prev.filter((b) => b.id !== id));

      const loadedMoves = await getInventoryMoves(user.uid);
      setInventoryMoves(loadedMoves || []);
    } else {
      const newBooks = books.filter((b) => b.id !== id);
      setBooks(newBooks);
      localStorage.setItem('kedee_local_books', JSON.stringify(newBooks));

      const newMoves = inventoryMoves.filter((m) => m.relatedDocumentId !== id);
      setInventoryMoves(newMoves);
      localStorage.setItem('kedee_local_inventory_moves', JSON.stringify(newMoves));
    }

    // Update metrics when entry is deleted
    const currentTotal = metrics?.totalDocumentsProcessed ?? books.length;
    const currentConfirmed = metrics?.confirmedEntries ?? books.filter((b) => b.status === 'confirmed').length;

    const newTotal = Math.max(0, currentTotal - 1);
    const newConfirmed = Math.max(0, currentConfirmed - (wasConfirmed ? 1 : 0));
    const newMinutesSaved = newConfirmed * 3;
    const newCompletionRate = newTotal === 0 ? 0 : Math.min(100, Math.round((newConfirmed / newTotal) * 100));

    const newMetrics: ImpactMetrics = {
      totalDocumentsProcessed: newTotal,
      confirmedEntries: newConfirmed,
      minutesSaved: newMinutesSaved,
      fieldsCorrected: metrics?.fieldsCorrected ?? 0,
      workflowCompletionRate: newCompletionRate,
    };

    setMetrics(newMetrics);

    if (storageMode === 'firestore' && user) {
      try {
        await saveMetrics(user.uid, newMetrics);
      } catch (e) {
        console.error('Không thể cập nhật metrics sau khi xóa:', e);
      }
    } else {
      localStorage.setItem('kedee_local_metrics', JSON.stringify(newMetrics));
    }
  };

  // ==================== VẬT TƯ / NGUYÊN VẬT LIỆU (INVENTORY ITEMS) ====================

  const addInventoryItem = async (item: InventoryItemInput): Promise<string> => {
    if (storageMode === 'firestore' && user) {
      const id = await saveInventoryItemFirestore(user.uid, item);
      const items = await getInventoryItemsFirestore(user.uid);
      setInventoryItems(items || []);
      const moves = await getInventoryMoves(user.uid);
      setInventoryMoves(moves || []);
      return id;
    } else {
      const id = item.id || `item-${Date.now()}`;
      const isNew = !item.id;
      const newItem: InventoryItem = {
        id,
        name: item.name.trim(),
        unit: item.unit.trim(),
        openingQuantity: Math.max(0, Number(item.openingQuantity) || 0),
        minimumQuantity: Math.max(0, Number(item.minimumQuantity) || 0),
        isArchived: Boolean(item.isArchived),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      const newItems = item.id
        ? inventoryItems.map((it) => (it.id === item.id ? { ...it, ...newItem } : it))
        : [newItem, ...inventoryItems];

      setInventoryItems(newItems);
      localStorage.setItem('kedee_local_inventory_items', JSON.stringify(newItems));

      if (isNew && newItem.openingQuantity > 0) {
        const openingMove: InventoryMove = {
          id: `move-${Date.now()}`,
          date: new Date().toISOString().slice(0, 10),
          type: 'opening',
          materialId: id,
          materialName: newItem.name,
          unit: newItem.unit,
          quantity: newItem.openingQuantity,
          note: 'Số dư đầu kỳ khởi tạo',
          createdAt: Date.now(),
        };
        const newMoves = [openingMove, ...inventoryMoves];
        setInventoryMoves(newMoves);
        localStorage.setItem('kedee_local_inventory_moves', JSON.stringify(newMoves));
      }

      return id;
    }
  };

  const archiveInventoryItem = async (itemId: string, isArchived: boolean) => {
    if (storageMode === 'firestore' && user) {
      await archiveInventoryItemFirestore(user.uid, itemId, isArchived);
      const items = await getInventoryItemsFirestore(user.uid);
      setInventoryItems(items || []);
    } else {
      const newItems = inventoryItems.map((it) =>
        it.id === itemId ? { ...it, isArchived, updatedAt: Date.now() } : it
      );
      setInventoryItems(newItems);
      localStorage.setItem('kedee_local_inventory_items', JSON.stringify(newItems));
    }
  };

  const deleteInventoryItem = async (itemId: string) => {
    if (storageMode === 'firestore' && user) {
      await deleteInventoryItemFirestore(user.uid, itemId);
      const items = await getInventoryItemsFirestore(user.uid);
      setInventoryItems(items || []);
    } else {
      const newItems = inventoryItems.filter((it) => it.id !== itemId);
      setInventoryItems(newItems);
      localStorage.setItem('kedee_local_inventory_items', JSON.stringify(newItems));
    }
  };

  // ==================== CHUYỂN ĐỘNG KHO (INVENTORY MOVES) ====================

  const addInventoryMove = async (move: NewInventoryMove): Promise<string> => {
    if (storageMode === 'firestore' && user) {
      const id = await saveInventoryMoveFirestore(user.uid, move);
      const moves = await getInventoryMoves(user.uid);
      setInventoryMoves(moves || []);
      return id;
    } else {
      const id = `move-${Date.now()}`;
      const newMove: InventoryMove = {
        ...move,
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      const newMoves = [newMove, ...inventoryMoves];
      setInventoryMoves(newMoves);
      localStorage.setItem('kedee_local_inventory_moves', JSON.stringify(newMoves));
      return id;
    }
  };

  const deleteInventoryMove = async (moveId: string) => {
    if (storageMode === 'firestore' && user) {
      await deleteInventoryMoveFirestore(user.uid, moveId);
      const moves = await getInventoryMoves(user.uid);
      setInventoryMoves(moves || []);
    } else {
      const newMoves = inventoryMoves.filter((m) => m.id !== moveId);
      setInventoryMoves(newMoves);
      localStorage.setItem('kedee_local_inventory_moves', JSON.stringify(newMoves));
    }
  };

  // ==================== ĐỊNH MỨC SẢN PHẨM / COMBO ====================

  const addComboRecipe = async (combo: ComboRecipeInput) => {
    if (storageMode === 'firestore' && user) {
      await saveComboRecipe(user.uid, combo);
      const loadedCombos = await getComboRecipes(user.uid);
      setCombos(loadedCombos || []);
    } else {
      const id = combo.id || `combo-${Date.now()}`;
      const newCombo: ComboRecipe = {
        id,
        name: combo.name.trim(),
        sellingUnit: combo.sellingUnit.trim(),
        materials: combo.materials,
        isArchived: Boolean(combo.isArchived),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      const newCombos = combo.id
        ? combos.map((c) => (c.id === combo.id ? { ...c, ...newCombo } : c))
        : [newCombo, ...combos];
      setCombos(newCombos);
      localStorage.setItem('kedee_local_combos', JSON.stringify(newCombos));
    }
  };

  const deleteComboRecipe = async (comboId: string) => {
    if (storageMode === 'firestore' && user) {
      await deleteComboRecipeFirestore(user.uid, comboId);
      const loadedCombos = await getComboRecipes(user.uid);
      setCombos(loadedCombos || []);
    } else {
      const newCombos = combos.filter((c) => c.id !== comboId);
      setCombos(newCombos);
      localStorage.setItem('kedee_local_combos', JSON.stringify(newCombos));
    }
  };

  const updateMetrics = (newMetrics: Partial<ImpactMetrics>) => {
    setMetrics((prev) => (prev ? { ...prev, ...newMetrics } : null));
  };

  return (
    <AppContext.Provider
      value={{
        user,
        profile,
        books,
        combos,
        inventoryItems,
        inventoryMoves,
        addBookEntry,
        deleteBookEntry,
        addInventoryItem,
        archiveInventoryItem,
        deleteInventoryItem,
        addInventoryMove,
        deleteInventoryMove,
        addComboRecipe,
        deleteComboRecipe,
        saveProfile,
        metrics,
        updateMetrics,
        activeTab,
        setActiveTab,
        authLoading,
        authError,
        storageMode,
        startLocalMode,
        signOutAndReturnToAuth,
        showProfileModal,
        setShowProfileModal,
        refreshData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
};
