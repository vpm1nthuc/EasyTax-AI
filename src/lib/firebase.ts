import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut as firebaseSignOut, 
  onAuthStateChanged,
  User,
  Auth
} from 'firebase/auth';
import { initializeFirestore, getFirestore, Firestore } from 'firebase/firestore';

export interface FirebaseClientConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

export function getFirebaseConfig(): FirebaseClientConfig {
  const env = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : (process.env as any || {});
  let authDomain = env.VITE_FIREBASE_AUTH_DOMAIN || '';
  const projectId = env.VITE_FIREBASE_PROJECT_ID || '';

  // Tự động chuẩn hóa authDomain:
  // authDomain của Firebase Auth bắt buộc phải là miền Firebase Hosting (<projectId>.firebaseapp.com hoặc <projectId>.web.app)
  // nơi có sẵn trang OAuth handler tại đường dẫn /__/auth/handler và đã được đăng ký redirect_uri trong Google OAuth client.
  // Với dự án hiện tại, domain OAuth handler chính xác là smooth-clone-2xctm-69626.firebaseapp.com.
  if (authDomain && (authDomain.includes('.ai.studio') || authDomain.includes('.run.app') || authDomain === 'smooth-clone-2xctm.firebaseapp.com')) {
    authDomain = 'smooth-clone-2xctm-69626.firebaseapp.com';
  }

  // Fallback nếu authDomain rỗng
  if (!authDomain) {
    authDomain = 'smooth-clone-2xctm-69626.firebaseapp.com';
  }

  return {
    apiKey: env.VITE_FIREBASE_API_KEY || '',
    authDomain,
    projectId,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: env.VITE_FIREBASE_APP_ID || '',
    firestoreDatabaseId: env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || '(default)',
  };
}

export function isFirebaseConfigured(): boolean {
  const config = getFirebaseConfig();
  return Boolean(config.apiKey && config.authDomain && config.projectId);
}

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

export function initFirebase() {
  if (!isFirebaseConfigured()) {
    return { app: null, auth: null, db: null, googleProvider: null };
  }

  if (!appInstance) {
    const config = getFirebaseConfig();
    const existingApps = getApps();
    appInstance = existingApps.length > 0 ? getApp() : initializeApp({
      apiKey: config.apiKey,
      authDomain: config.authDomain,
      projectId: config.projectId,
      storageBucket: config.storageBucket,
      messagingSenderId: config.messagingSenderId,
      appId: config.appId,
    });
  }

  if (appInstance && !authInstance) {
    authInstance = getAuth(appInstance);
  }

  if (appInstance && !dbInstance) {
    const config = getFirebaseConfig();
    // Preserve use of the default Firestore database unless a valid configured database ID is explicitly supplied
    const rawDbId = (config.firestoreDatabaseId || '').trim();
    const databaseId = rawDbId && rawDbId !== '(default)' && rawDbId !== 'default'
      ? rawDbId
      : undefined;

    // Use initializeFirestore with experimentalAutoDetectLongPolling: true to fall back
    // from QUIC/WebSocket issues to HTTP long-polling where needed.
    // Safely handle Firebase's "Firestore has already been initialized" error by returning existing instance.
    try {
      dbInstance = databaseId
        ? initializeFirestore(appInstance, { experimentalAutoDetectLongPolling: true }, databaseId)
        : initializeFirestore(appInstance, { experimentalAutoDetectLongPolling: true });
    } catch (err: any) {
      dbInstance = databaseId
        ? getFirestore(appInstance, databaseId)
        : getFirestore(appInstance);
    }
  }

  if (!googleProviderInstance) {
    googleProviderInstance = new GoogleAuthProvider();
    googleProviderInstance.setCustomParameters({ prompt: 'select_account' });
  }

  app = appInstance;
  auth = authInstance;
  db = dbInstance;
  googleProvider = googleProviderInstance;

  return {
    app: appInstance,
    auth: authInstance,
    db: dbInstance,
    googleProvider: googleProviderInstance,
  };
}

export let app: FirebaseApp | null = null;
export let auth: Auth | null = null;
export let db: Firestore | null = null;
export let googleProvider: GoogleAuthProvider | null = null;

// Initialize on load if configured
initFirebase();

export function getFirebaseErrorMessage(error: any): string {
  if (!error) return 'Đã xảy ra lỗi không xác định.';
  const code = error.code || '';
  const message = error.message || '';

  if (code === 'auth/popup-blocked') {
    return 'Trình duyệt đã chặn cửa sổ đăng nhập Google. Vui lòng cho phép popup để tiếp tục.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Cửa sổ đăng nhập đã bị đóng trước khi hoàn tất.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Tên miền hiện tại chưa được cấp quyền đăng nhập trong Firebase Console (Authorized Domains).';
  }
  if (code === 'auth/invalid-continue-uri') {
    return 'Đường dẫn chuyển tiếp xác thực không hợp lệ.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Lỗi kết nối mạng khi liên lạc với Firebase. Vui lòng kiểm tra lại đường truyền.';
  }
  if (code === 'auth/user-disabled') {
    return 'Tài khoản người dùng đã bị tạm khóa.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Thao tác đăng nhập trước đó đã bị hủy.';
  }
  if (!isFirebaseConfigured()) {
    return 'Chưa cấu hình Firebase đầy đủ qua biến môi trường VITE_FIREBASE_*. Vui lòng cấu hình hoặc sử dụng chế độ dùng thử.';
  }

  return message || 'Lỗi xác thực Firebase. Vui lòng thử lại sau.';
}

export async function loginWithGoogle(): Promise<User> {
  const { auth, googleProvider } = initFirebase();
  if (!auth || !googleProvider) {
    throw new Error('Chưa cấu hình Firebase đầy đủ qua biến môi trường VITE_FIREBASE_*.');
  }

  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function logoutFirebase(): Promise<void> {
  const { auth } = initFirebase();
  if (auth) {
    await firebaseSignOut(auth);
  }
}

export const logoutUser = logoutFirebase;
export const logout = logoutFirebase;

export function getCurrentUser(): User | null {
  const { auth } = initFirebase();
  return auth?.currentUser || null;
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  const { auth } = initFirebase();
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function getRefreshedIdToken(): Promise<string | null> {
  const { auth } = initFirebase();
  if (!auth || !auth.currentUser) {
    return null;
  }
  return await auth.currentUser.getIdToken(true);
}
