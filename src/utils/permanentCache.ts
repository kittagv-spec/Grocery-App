import { LedgerSnapshot } from '../types/ledger';

const DB_NAME = 'larder-ledger-permanent-cache';
const DB_VERSION = 1;
const STORE_CACHE = 'cache_store';
const STORE_HANDLES = 'folder_handles';
const SNAPSHOT_KEY = 'latest_snapshot';
const DIRECTORY_HANDLE_KEY = 'grocery_documents_dir';

// Minimal TypeScript declarations for File System Access API
export interface FileSystemDirectoryHandleLike {
  name: string;
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<FileSystemDirectoryHandleLike>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<FileSystemFileHandleLike>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

export interface FileSystemFileHandleLike {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: Blob | BufferSource | string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
      startIn?: 'documents' | 'downloads' | 'desktop';
    }) => Promise<FileSystemDirectoryHandleLike>;
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
      startIn?: 'documents' | 'downloads' | 'desktop';
      types?: Array<{
        description: string;
        accept: Record<string, string[]>;
      }>;
    }) => Promise<FileSystemFileHandleLike>;
  }
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE);
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function requestPersistentBrowserStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const alreadyPersisted = await navigator.storage.persisted();
      if (alreadyPersisted) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported environments
  }
  return false;
}

export async function saveSnapshotToIndexedDb(snapshot: LedgerSnapshot): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHE, 'readwrite');
      tx.objectStore(STORE_CACHE).put(snapshot, SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // localStorage remains active fallback
  }
}

export async function loadSnapshotFromIndexedDb(): Promise<LedgerSnapshot | null> {
  try {
    const db = await openCacheDb();
    const result = await new Promise<LedgerSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHE, 'readonly');
      const req = tx.objectStore(STORE_CACHE).get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve((req.result as LedgerSnapshot | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export async function saveDirectoryHandle(
  handle: FileSystemDirectoryHandleLike | null
): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HANDLES, 'readwrite');
      if (handle) {
        tx.objectStore(STORE_HANDLES).put(handle, DIRECTORY_HANDLE_KEY);
      } else {
        tx.objectStore(STORE_HANDLES).delete(DIRECTORY_HANDLE_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB handle storage failures
  }
}

export async function loadSavedDirectoryHandle(): Promise<FileSystemDirectoryHandleLike | null> {
  try {
    const db = await openCacheDb();
    const result = await new Promise<FileSystemDirectoryHandleLike | null>((resolve, reject) => {
      const tx = db.transaction(STORE_HANDLES, 'readonly');
      const req = tx.objectStore(STORE_HANDLES).get(DIRECTORY_HANDLE_KEY);
      req.onsuccess = () =>
        resolve((req.result as FileSystemDirectoryHandleLike | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function ensureDirectoryPermission(
  handle: FileSystemDirectoryHandleLike,
  requestIfNeeded = true
): Promise<boolean> {
  try {
    if (handle.queryPermission) {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return true;
    }
    if (requestIfNeeded && handle.requestPermission) {
      const state = await handle.requestPermission({ mode: 'readwrite' });
      return state === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Prompts user to choose Documents (or any folder) and automatically ensures a
 * `Grocery` subfolder exists inside it unless they picked a folder already named `Grocery`.
 */
export async function linkDocumentsGroceryFolder(): Promise<{
  groceryDir: FileSystemDirectoryHandleLike;
  displayPath: string;
}> {
  if (!window.showDirectoryPicker) {
    throw new Error('Folder picker is not supported in this browser.');
  }
  const pickedDir = await window.showDirectoryPicker({
    id: 'larder-grocery-documents',
    mode: 'readwrite',
    startIn: 'documents',
  });

  const alreadyGrocery = pickedDir.name.toLowerCase() === 'grocery';
  const groceryDir = alreadyGrocery
    ? pickedDir
    : await pickedDir.getDirectoryHandle('Grocery', { create: true });

  const displayPath = alreadyGrocery
    ? `${pickedDir.name}/`
    : `${pickedDir.name}/Grocery/`;

  await saveDirectoryHandle(groceryDir);
  return { groceryDir, displayPath };
}

export async function writeFilesToGroceryFolder(
  groceryDir: FileSystemDirectoryHandleLike,
  files: Array<{ filename: string; content: Blob | string }>
): Promise<void> {
  const permitted = await ensureDirectoryPermission(groceryDir, true);
  if (!permitted) {
    throw new Error('Permission to write to the Grocery folder was denied.');
  }
  for (const file of files) {
    const fileHandle = await groceryDir.getFileHandle(file.filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(file.content);
    await writable.close();
  }
}

export async function readCacheFromGroceryFolder(
  groceryDir: FileSystemDirectoryHandleLike
): Promise<string | null> {
  const permitted = await ensureDirectoryPermission(groceryDir, true);
  if (!permitted) {
    throw new Error('Permission to read the Grocery folder was denied.');
  }
  try {
    const fileHandle = await groceryDir.getFileHandle('grocery-permanent-cache.json', {
      create: false,
    });
    const file = await fileHandle.getFile();
    return await file.text();
  } catch {
    return null;
  }
}
