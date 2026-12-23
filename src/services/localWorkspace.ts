import { WorkspaceData } from '../data/sampleWorkspace';

const STORAGE_KEY = 'ledgerstead:workspace';
/** Khóa của bản cũ mang tên KêDễ AI, chỉ dùng để chuyển sổ sang khóa mới. */
const LEGACY_STORAGE_KEY = 'kede-ai:workspace';
const SCHEMA_VERSION = 1;

export type WorkspaceCollection = Exclude<keyof WorkspaceData, 'profile'>;

interface StoredWorkspace extends WorkspaceData {
  version: number;
  isSample: boolean;
}

const emptyWorkspace = (): StoredWorkspace => ({
  version: SCHEMA_VERSION,
  isSample: false,
  profile: null,
  bookEntries: [],
  inventoryItems: [],
  inventoryMoves: [],
  comboRecipes: [],
});

/** Sổ lưu trong trình duyệt, dùng khi không đăng nhập. Không gửi dữ liệu đi đâu. */
export class LocalWorkspace {
  private data: StoredWorkspace;
  private listeners = new Map<WorkspaceCollection, Set<(items: any[]) => void>>();

  private constructor(private storage: Storage, data: StoredWorkspace) {
    this.data = data;
  }

  static exists(storage: Storage): boolean {
    return LocalWorkspace.read(storage) !== null;
  }

  static open(storage: Storage): LocalWorkspace {
    return new LocalWorkspace(storage, LocalWorkspace.read(storage) || emptyWorkspace());
  }

  static create(storage: Storage, seed?: WorkspaceData): LocalWorkspace {
    const workspace = new LocalWorkspace(storage, {
      ...emptyWorkspace(),
      ...seed,
      isSample: Boolean(seed),
    });
    workspace.persist();
    return workspace;
  }

  static remove(storage: Storage): void {
    storage.removeItem(STORAGE_KEY);
    storage.removeItem(LEGACY_STORAGE_KEY);
  }

  private static read(storage: Storage): StoredWorkspace | null {
    try {
      const legacy = storage.getItem(LEGACY_STORAGE_KEY);
      if (legacy !== null && storage.getItem(STORAGE_KEY) === null) {
        storage.setItem(STORAGE_KEY, legacy);
        storage.removeItem(LEGACY_STORAGE_KEY);
      }
      const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || 'null');
      return parsed?.version === SCHEMA_VERSION ? { ...emptyWorkspace(), ...parsed } : null;
    } catch {
      return null;
    }
  }

  get isSample(): boolean {
    return this.data.isSample;
  }

  get profile() {
    return this.data.profile;
  }

  setProfile(profile: WorkspaceData['profile']): void {
    this.commit({ profile });
  }

  list<T>(name: WorkspaceCollection): T[] {
    return [...this.data[name]] as unknown as T[];
  }

  /** Ghi và xóa nhiều mục trong một lần lưu, để sổ và kho không lệch nhau. */
  apply(changes: {
    put?: Array<{ collection: WorkspaceCollection; item: { id: string } }>;
    remove?: Array<{ collection: WorkspaceCollection; id: string }>;
  }): void {
    const next: Partial<Record<WorkspaceCollection, any[]>> = {};
    const listOf = (name: WorkspaceCollection) => (next[name] ??= [...this.data[name]]);
    for (const { collection, id } of changes.remove || []) {
      next[collection] = listOf(collection).filter((x) => x.id !== id);
    }
    for (const { collection, item } of changes.put || []) {
      const items = listOf(collection);
      const index = items.findIndex((x) => x.id === item.id);
      if (index >= 0) items[index] = item;
      else items.unshift(item);
    }
    this.commit(next as Partial<StoredWorkspace>);
    for (const name of Object.keys(next) as WorkspaceCollection[]) {
      this.listeners.get(name)?.forEach((listener) => listener(this.list(name)));
    }
  }

  subscribe(name: WorkspaceCollection, listener: (items: any[]) => void): () => void {
    const set = this.listeners.get(name) || new Set();
    this.listeners.set(name, set);
    set.add(listener);
    listener(this.list(name));
    return () => set.delete(listener);
  }

  private commit(patch: Partial<StoredWorkspace>): void {
    const previous = this.data;
    this.data = { ...previous, ...patch };
    try {
      this.persist();
    } catch {
      this.data = previous;
      throw new Error('Trình duyệt không lưu được dữ liệu (hết dung lượng hoặc bị chặn).');
    }
  }

  private persist(): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
  }
}
