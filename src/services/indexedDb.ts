import type {
  AssistantChatMessage,
  ClassBundle,
  RaporTemplateStore,
  SchoolIdentity,
  TeacherAccount,
} from '../types/nilai';

const DB_NAME = 'nilaikita_db';
const DB_VERSION = 1;
const STORE_STATE = 'workspace_state';
const STATE_KEY = 'root_workspace';
const TEMPLATE_KEY = 'rapor_templates_v1';
const TEMPLATE_FALLBACK_LS_KEY = 'nilaikita_rapor_templates_v1';
const ASSISTANT_CHAT_KEY = 'assistant_chats_v1';
const ASSISTANT_CHAT_FALLBACK_LS_KEY = 'nilaikita_assistant_chats_v1';

export interface PersistedWorkspaceState {
  activeClassId: string;
  classes: ClassBundle[];
  initialized: boolean;
  teacherAccounts?: TeacherAccount[];
  globalSchoolIdentity?: SchoolIdentity;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB.'));
  });
}

export async function loadWorkspaceFromIndexedDB(): Promise<PersistedWorkspaceState | null> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const store = tx.objectStore(STORE_STATE);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as PersistedWorkspaceState) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB read fallback:', err);
    try {
      const raw = localStorage.getItem('nilaikita_fallback_state');
      return raw ? (JSON.parse(raw) as PersistedWorkspaceState) : null;
    } catch {
      return null;
    }
  }
}

export async function saveWorkspaceToIndexedDB(state: PersistedWorkspaceState): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      const store = tx.objectStore(STORE_STATE);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB write fallback:', err);
    try {
      localStorage.setItem('nilaikita_fallback_state', JSON.stringify(state));
    } catch {
      // ignore storage quota errors on fallback
    }
  }
}

export async function loadRaporTemplateStore(): Promise<RaporTemplateStore | null> {
  try {
    const db = await openDatabase();
    const res = await new Promise<RaporTemplateStore | null>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const store = tx.objectStore(STORE_STATE);
      const req = store.get(TEMPLATE_KEY);
      req.onsuccess = () => resolve((req.result as RaporTemplateStore) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (res) return res;
  } catch (err) {
    console.warn('IndexedDB template read fallback:', err);
  }
  try {
    const raw = localStorage.getItem(TEMPLATE_FALLBACK_LS_KEY);
    return raw ? (JSON.parse(raw) as RaporTemplateStore) : null;
  } catch {
    return null;
  }
}

export async function saveRaporTemplateStore(storeData: RaporTemplateStore): Promise<void> {
  try {
    localStorage.setItem(TEMPLATE_FALLBACK_LS_KEY, JSON.stringify(storeData));
  } catch {
    // ignore fallback storage error
  }
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      const store = tx.objectStore(STORE_STATE);
      const req = store.put(storeData, TEMPLATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB template write fallback:', err);
  }
}

export type AssistantChatStore = Record<string, AssistantChatMessage[]>;

export async function loadAssistantChatStore(): Promise<AssistantChatStore> {
  try {
    const db = await openDatabase();
    const res = await new Promise<AssistantChatStore | null>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const store = tx.objectStore(STORE_STATE);
      const req = store.get(ASSISTANT_CHAT_KEY);
      req.onsuccess = () => resolve((req.result as AssistantChatStore) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (res && typeof res === 'object') return res;
  } catch (err) {
    console.warn('IndexedDB assistant chat read fallback:', err);
  }
  try {
    const raw = localStorage.getItem(ASSISTANT_CHAT_FALLBACK_LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as AssistantChatStore) : {};
  } catch {
    return {};
  }
}

export async function saveAssistantChatStore(chatStore: AssistantChatStore): Promise<void> {
  const sanitized: AssistantChatStore = {};
  for (const [clsId, msgs] of Object.entries(chatStore)) {
    if (Array.isArray(msgs)) {
      sanitized[clsId] = msgs.slice(-60);
    }
  }
  try {
    localStorage.setItem(ASSISTANT_CHAT_FALLBACK_LS_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore fallback storage error
  }
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      const store = tx.objectStore(STORE_STATE);
      const req = store.put(sanitized, ASSISTANT_CHAT_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB assistant chat write fallback:', err);
  }
}

export const RAW_DB_RESET_EPOCH = '2026_12_14_raw_v1';
export const DB_RESET_EPOCH_KEY = 'nilaibaik_db_reset_epoch';

const FALLBACK_LOCAL_KEYS = [
  'nilaikita_fallback_state',
  TEMPLATE_FALLBACK_LS_KEY,
  ASSISTANT_CHAT_FALLBACK_LS_KEY,
];

const SESSION_KEYS_TO_CLEAR = ['nilaibaik_local_role_session_v1'];

export async function clearAllLocalDatabases(): Promise<void> {
  try {
    if (typeof indexedDB !== 'undefined') {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_STATE, 'readwrite');
        const store = tx.objectStore(STORE_STATE);
        const req = store.clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      db.close();
    }
  } catch (err) {
    console.warn('IndexedDB clear warning:', err);
  }

  try {
    if (typeof localStorage !== 'undefined') {
      for (const key of FALLBACK_LOCAL_KEYS) {
        localStorage.removeItem(key);
      }
      const dynamicKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith('nilaibaik_auto_backup_v1')) {
          dynamicKeys.push(k);
        }
      }
      for (const k of dynamicKeys) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore storage access issues
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      for (const key of SESSION_KEYS_TO_CLEAR) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // ignore sessionStorage access issues
  }
}

export async function ensureRawDatabaseResetEpoch(
  epoch: string = RAW_DB_RESET_EPOCH
): Promise<boolean> {
  try {
    if (typeof localStorage === 'undefined') return false;
    const current = localStorage.getItem(DB_RESET_EPOCH_KEY);
    if (current === epoch) {
      return false;
    }
    await clearAllLocalDatabases();
    localStorage.setItem(DB_RESET_EPOCH_KEY, epoch);
    return true;
  } catch {
    return false;
  }
}
