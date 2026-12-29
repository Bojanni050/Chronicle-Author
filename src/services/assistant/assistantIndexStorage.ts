import type { EmbeddedChapterIndex } from '../../types/assistant';

const DB_NAME = 'chronicle_assistant_index_db';
const DB_VERSION = 1;
const STORE_NAME = 'indices';
let databasePromise: Promise<IDBDatabase> | null = null;

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed'));
    transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted'));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not available'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
        store.createIndex('bookKey', 'bookKey', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open assistant index database'));
  });

  return databasePromise;
}

export async function loadEmbeddedChapterIndex(cacheKey: string): Promise<EmbeddedChapterIndex | null> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readonly');
  const request = transaction.objectStore(STORE_NAME).get(cacheKey);
  return (await requestResult(request)) || null;
}

export async function saveEmbeddedChapterIndex(record: EmbeddedChapterIndex): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).put(record);
  await transactionDone(transaction);
}

export async function listEmbeddedChapterIndexes(bookKey: string): Promise<EmbeddedChapterIndex[]> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readonly');
  const index = transaction.objectStore(STORE_NAME).index('bookKey');
  return requestResult(index.getAll(bookKey));
}

export async function deleteAssistantBookIndexes(bookKey: string): Promise<void> {
  const database = await openDatabase();
  const readTransaction = database.transaction(STORE_NAME, 'readonly');
  const keys = await requestResult(
    readTransaction.objectStore(STORE_NAME).index('bookKey').getAllKeys(bookKey)
  );

  const writeTransaction = database.transaction(STORE_NAME, 'readwrite');
  const done = transactionDone(writeTransaction);
  const store = writeTransaction.objectStore(STORE_NAME);
  keys.forEach(key => store.delete(key));
  await done;
}

export async function clearAssistantIndexes(): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).clear();
  await transactionDone(transaction);
}
