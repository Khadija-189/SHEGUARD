import { openDB, type IDBPDatabase } from 'idb';
import {
  DB_NAME,
  DB_VERSION,
  INDEXES,
  KEY_PATHS,
  STORE_NAMES,
  type StoreName,
  type StoreRecords,
} from './schema';

type Db = IDBPDatabase<any>;

let dbPromise: Promise<Db> | null = null;

/**
 * Create any missing stores/indexes. Each future schema version adds a
 * `if (oldVersion < N)` block here; existing data is never dropped.
 */
function upgrade(db: Db, oldVersion: number, _newVersion: number | null, tx: any): void {
  if (oldVersion < 1) {
    for (const name of STORE_NAMES) {
      const store = db.createObjectStore(name, { keyPath: KEY_PATHS[name] });
      for (const [indexName, keyPath] of INDEXES[name] ?? []) {
        store.createIndex(indexName, keyPath);
      }
    }
  }
  void tx;
}

export function getDb(): Promise<Db> {
  if (!dbPromise) {
    dbPromise = openDB<any>(DB_NAME, DB_VERSION, { upgrade }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

/** Close the connection and forget it (used by tests and "clear all data"). */
export async function closeDb(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise;
    db.close();
    dbPromise = null;
  }
}

export async function putRecord<S extends StoreName>(
  store: S,
  value: StoreRecords[S],
): Promise<void> {
  const db = await getDb();
  await db.put(store, value);
}

export async function getRecord<S extends StoreName>(
  store: S,
  key: string,
): Promise<StoreRecords[S] | undefined> {
  const db = await getDb();
  return (await db.get(store, key)) as StoreRecords[S] | undefined;
}

export async function getAllRecords<S extends StoreName>(store: S): Promise<StoreRecords[S][]> {
  const db = await getDb();
  return (await db.getAll(store)) as StoreRecords[S][];
}

export async function deleteRecord(store: StoreName, key: string): Promise<void> {
  const db = await getDb();
  await db.delete(store, key);
}

export async function clearStore(store: StoreName): Promise<void> {
  const db = await getDb();
  await db.clear(store);
}

export async function clearAllStores(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction([...STORE_NAMES], 'readwrite');
  await Promise.all([...STORE_NAMES.map((n) => tx.objectStore(n).clear()), tx.done]);
}
