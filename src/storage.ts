import type { AppSession, CampaignConfig, PropagandaPiece, Supplier } from './types';

const DB_NAME = 'propaganda_ine_db';
const DB_VERSION = 1;
const STORE_KV = 'kv';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }
}

export async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(key, JSON.stringify(value));
  }
}

export const KEYS = {
  PIECES: 'pieces_v5',
  SUPPLIERS: 'suppliers_v1',
  CONFIG: 'config_v2',
  SESSION: 'session_v1',
  TICKETS: 'tickets_v1',
};

export async function loadAllData(
  seedPieces: PropagandaPiece[],
  seedSuppliers: Supplier[],
  seedConfig: CampaignConfig
): Promise<{
  pieces: PropagandaPiece[];
  suppliers: Supplier[];
  config: CampaignConfig;
  session: AppSession | null;
}> {
  const [pieces, suppliers, config, session] = await Promise.all([
    idbGet<PropagandaPiece[]>(KEYS.PIECES),
    idbGet<Supplier[]>(KEYS.SUPPLIERS),
    idbGet<CampaignConfig>(KEYS.CONFIG),
    idbGet<AppSession>(KEYS.SESSION),
  ]);

  if (!pieces) await idbSet(KEYS.PIECES, seedPieces);
  if (!suppliers) await idbSet(KEYS.SUPPLIERS, seedSuppliers);
  if (!config) await idbSet(KEYS.CONFIG, seedConfig);

  return {
    pieces: pieces ?? seedPieces,
    suppliers: suppliers ?? seedSuppliers,
    config: config ?? seedConfig,
    session,
  };
}
