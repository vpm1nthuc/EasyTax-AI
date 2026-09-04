import {
  doc,
  collection,
  getDocs,
  getDoc,
  setDoc,
  deleteDoc,
  updateDoc,
  runTransaction,
  query,
  orderBy,
  where,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import {
  BookEntry,
  ImpactMetrics,
  ComboRecipe,
  InventoryMove,
  InventoryItem,
  UserFeedback,
  BusinessProfile,
  ComboRecipeInput,
  InventoryItemInput,
  NewInventoryMove,
} from '../types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path,
  };
  console.error('[Firestore Error]', JSON.stringify(errInfo));
  throw new Error(errInfo.error);
}

// Generate a deterministic SHA-256 fingerprint for a book entry
export async function generateFingerprint(
  entry: Omit<BookEntry, 'id' | 'status' | 'createdAt' | 'updatedAt' | 'source' | 'documentFingerprint'>
): Promise<string> {
  const raw = `${entry.transactionDate}|${entry.documentNumber}|${entry.amount}|${entry.transactionType}`
    .toLowerCase()
    .trim();
  const encoder = new TextEncoder();
  const data = encoder.encode(raw);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const saveBookEntryFirestore = async (
  uid: string,
  entry: Omit<BookEntry, 'id' | 'createdAt' | 'updatedAt'>,
  inventoryMoves?: NewInventoryMove[]
): Promise<string> => {
  const fingerprint = await generateFingerprint(entry);
  const docPath = `users/${uid}/bookEntries/${fingerprint}`;
  const docRef = doc(db, docPath);

  try {
    // Check existing entry
    const existingDoc = await getDoc(docRef);
    if (existingDoc.exists()) {
      const existingData = existingDoc.data() as BookEntry;
      if (existingData.status === 'confirmed' && entry.status === 'confirmed' && (!inventoryMoves || inventoryMoves.length === 0)) {
        // Just updating or retrying
      }
    }

    const batch = writeBatch(db);

    batch.set(docRef, {
      ...entry,
      documentFingerprint: fingerprint,
      createdAt: existingDoc.exists() ? existingDoc.data()?.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // If there are inventory moves attached to this entry, remove any previous moves for this document to prevent duplicates
    const movesQuery = query(
      collection(db, `users/${uid}/inventoryMoves`),
      where('relatedDocumentId', '==', fingerprint)
    );
    const existingMovesSnap = await getDocs(movesQuery);
    existingMovesSnap.docs.forEach((mDoc) => {
      batch.delete(mDoc.ref);
    });

    // If confirmed and new moves provided, insert them
    if (entry.status === 'confirmed' && inventoryMoves && inventoryMoves.length > 0) {
      inventoryMoves.forEach((move) => {
        const moveRef = doc(collection(db, `users/${uid}/inventoryMoves`));
        batch.set(moveRef, {
          date: move.date,
          type: move.type || 'out',
          materialId: move.materialId || '',
          materialName: move.materialName,
          unit: move.unit,
          quantity: Number(move.quantity) || 0,
          relatedDocumentId: fingerprint,
          comboId: move.comboId || '',
          comboName: move.comboName || '',
          note: move.note || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    await batch.commit();
    return fingerprint;
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
};

export const deleteBookEntryFirestore = async (uid: string, entryId: string): Promise<void> => {
  const path = `users/${uid}/bookEntries/${entryId}`;
  try {
    const batch = writeBatch(db);
    const entryRef = doc(db, path);
    batch.delete(entryRef);

    // Remove only moves created by this specific entry
    const movesQuery = query(
      collection(db, `users/${uid}/inventoryMoves`),
      where('relatedDocumentId', '==', entryId)
    );
    const movesSnapshot = await getDocs(movesQuery);

    movesSnapshot.docs.forEach((moveDoc) => {
      batch.delete(moveDoc.ref);
    });

    await batch.commit();
  } catch (error: any) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};

export const getBookEntriesFirestore = async (uid: string): Promise<BookEntry[]> => {
  const path = `users/${uid}/bookEntries`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : data.createdAt,
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : data.updatedAt,
      } as BookEntry;
    });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

// ==================== INVENTORY ITEMS (VẬT LIỆU) ====================

export const getInventoryItemsFirestore = async (uid: string): Promise<InventoryItem[]> => {
  const path = `users/${uid}/inventoryItems`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name,
        unit: data.unit,
        openingQuantity: Number(data.openingQuantity) || 0,
        minimumQuantity: Number(data.minimumQuantity) || 0,
        isArchived: Boolean(data.isArchived),
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : data.createdAt || Date.now(),
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : data.updatedAt || Date.now(),
      } as InventoryItem;
    });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

export const saveInventoryItemFirestore = async (
  uid: string,
  item: InventoryItemInput
): Promise<string> => {
  const existingId = item.id;
  const path = existingId ? `users/${uid}/inventoryItems/${existingId}` : `users/${uid}/inventoryItems`;
  try {
    const docRef = existingId ? doc(db, path) : doc(collection(db, path));
    const isNew = !existingId;
    const itemId = docRef.id;

    const dataToSave = {
      name: item.name.trim(),
      unit: item.unit.trim(),
      openingQuantity: Math.max(0, Number(item.openingQuantity) || 0),
      minimumQuantity: Math.max(0, Number(item.minimumQuantity) || 0),
      isArchived: Boolean(item.isArchived),
      updatedAt: serverTimestamp(),
      ...(isNew ? { createdAt: serverTimestamp() } : {}),
    };

    const batch = writeBatch(db);
    batch.set(docRef, dataToSave, { merge: true });

    // If new item with openingQuantity > 0, create an opening movement automatically
    if (isNew && dataToSave.openingQuantity > 0) {
      const moveRef = doc(collection(db, `users/${uid}/inventoryMoves`));
      batch.set(moveRef, {
        date: new Date().toISOString().slice(0, 10),
        type: 'opening',
        materialId: itemId,
        materialName: dataToSave.name,
        unit: dataToSave.unit,
        quantity: dataToSave.openingQuantity,
        relatedDocumentId: '',
        comboId: '',
        comboName: '',
        note: 'Số dư đầu kỳ khởi tạo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return itemId;
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const archiveInventoryItemFirestore = async (
  uid: string,
  itemId: string,
  isArchived: boolean
): Promise<void> => {
  const path = `users/${uid}/inventoryItems/${itemId}`;
  try {
    const docRef = doc(db, path);
    await updateDoc(docRef, {
      isArchived,
      updatedAt: serverTimestamp(),
    });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
};

export const deleteInventoryItemFirestore = async (
  uid: string,
  itemId: string
): Promise<void> => {
  const path = `users/${uid}/inventoryItems/${itemId}`;
  try {
    const docRef = doc(db, path);
    await deleteDoc(docRef);
  } catch (error: any) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};

// ==================== INVENTORY MOVES (CHUYỂN ĐỘNG KHO) ====================

export const getInventoryMoves = async (uid: string): Promise<InventoryMove[]> => {
  const path = `users/${uid}/inventoryMoves`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        date: data.date,
        type: data.type || 'out',
        materialId: data.materialId || '',
        materialName: data.materialName,
        unit: data.unit,
        quantity: Number(data.quantity) || 0,
        relatedDocumentId: data.relatedDocumentId || '',
        comboId: data.comboId || '',
        comboName: data.comboName || '',
        note: data.note || '',
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : data.createdAt || Date.now(),
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : data.updatedAt || Date.now(),
      } as InventoryMove;
    });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

export const saveInventoryMoveFirestore = async (
  uid: string,
  move: NewInventoryMove
): Promise<string> => {
  const path = `users/${uid}/inventoryMoves`;
  try {
    const docRef = doc(collection(db, path));
    await setDoc(docRef, {
      date: move.date,
      type: move.type,
      materialId: move.materialId || '',
      materialName: move.materialName.trim(),
      unit: move.unit.trim(),
      quantity: Number(move.quantity) || 0,
      relatedDocumentId: move.relatedDocumentId || '',
      comboId: move.comboId || '',
      comboName: move.comboName || '',
      note: move.note || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error: any) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
};

export const deleteInventoryMoveFirestore = async (
  uid: string,
  moveId: string
): Promise<void> => {
  const path = `users/${uid}/inventoryMoves/${moveId}`;
  try {
    const docRef = doc(db, path);
    await deleteDoc(docRef);
  } catch (error: any) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};

// ==================== COMBO RECIPES (ĐỊNH MỨC SẢN PHẨM / COMBO) ====================

export const getComboRecipes = async (uid: string): Promise<ComboRecipe[]> => {
  const path = `users/${uid}/comboRecipes`;
  try {
    const snapshot = await getDocs(collection(db, path));
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name,
        sellingUnit: data.sellingUnit,
        materials: Array.isArray(data.materials) ? data.materials : [],
        isArchived: Boolean(data.isArchived),
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : data.createdAt,
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : data.updatedAt,
      } as ComboRecipe;
    });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

export const saveComboRecipe = async (uid: string, combo: ComboRecipeInput): Promise<string> => {
  const existingId = combo.id;
  const path = existingId ? `users/${uid}/comboRecipes/${existingId}` : `users/${uid}/comboRecipes`;
  try {
    const docRef = existingId ? doc(db, path) : doc(collection(db, path));
    const { id, ...dataToSave } = combo;

    await setDoc(
      docRef,
      {
        ...dataToSave,
        updatedAt: serverTimestamp(),
        ...(existingId ? {} : { createdAt: serverTimestamp() }),
      },
      { merge: true }
    );
    return docRef.id;
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const deleteComboRecipeFirestore = async (uid: string, comboId: string): Promise<void> => {
  const path = `users/${uid}/comboRecipes/${comboId}`;
  try {
    const docRef = doc(db, path);
    await deleteDoc(docRef);
  } catch (error: any) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};

// ==================== METRICS & PROFILE & FEEDBACK ====================

export const getMetrics = async (uid: string): Promise<ImpactMetrics | null> => {
  const path = `users/${uid}/metrics/main`;
  try {
    const docRef = doc(db, path);
    const snapshot = await getDoc(docRef);
    if (snapshot.exists()) {
      return snapshot.data() as ImpactMetrics;
    }
    return null;
  } catch (error: any) {
    handleFirestoreError(error, OperationType.GET, path);
  }
};

export const saveMetrics = async (uid: string, metrics: ImpactMetrics) => {
  const path = `users/${uid}/metrics/main`;
  try {
    const docRef = doc(db, path);
    await setDoc(docRef, metrics, { merge: true });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const getProfile = async (uid: string): Promise<BusinessProfile | null> => {
  const path = `users/${uid}/profile/main`;
  try {
    const docRef = doc(db, path);
    const snapshot = await getDoc(docRef);
    if (snapshot.exists()) {
      return { id: snapshot.id, ...snapshot.data() } as BusinessProfile;
    }
    return null;
  } catch (error: any) {
    handleFirestoreError(error, OperationType.GET, path);
  }
};

export const saveProfile = async (uid: string, profile: Omit<BusinessProfile, 'id'>) => {
  const path = `users/${uid}/profile/main`;
  try {
    const docRef = doc(db, path);
    await setDoc(docRef, profile, { merge: true });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const getFeedback = async (uid: string): Promise<UserFeedback[]> => {
  const path = `users/${uid}/feedback`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : data.createdAt,
      } as UserFeedback;
    });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

export const saveFeedback = async (uid: string, feedback: Omit<UserFeedback, 'id' | 'createdAt'>) => {
  const path = `users/${uid}/feedback`;
  try {
    const docRef = doc(collection(db, path));
    await setDoc(docRef, {
      ...feedback,
      createdAt: serverTimestamp(),
    });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
};
