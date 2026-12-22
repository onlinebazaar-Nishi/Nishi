import { useEffect, useState } from 'react';

export const MAX_MEDIA_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

const DB_NAME = 'nishi_media_db_v1';
const STORE_NAME = 'media_blobs';
const IDB_PREFIX = 'idb:';

const resolvedObjectUrls = new Map<string, string>();

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB খোলা যায়নি।'));
  });
}

export async function saveLocalMedia(file: File): Promise<string> {
  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    throw new Error('ফাইলের সাইজ ১০০ MB-এর বেশি হতে পারবে না।');
  }
  const db = await openMediaDb();
  const key = `m_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(file, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('মিডিয়া সংরক্ষণ করা যায়নি।'));
  });
  const ref = `${IDB_PREFIX}${key}`;
  resolvedObjectUrls.set(ref, URL.createObjectURL(file));
  return ref;
}

export async function getLocalMediaUrl(ref: string): Promise<string | null> {
  if (!ref || !ref.startsWith(IDB_PREFIX)) return ref || null;
  const cached = resolvedObjectUrls.get(ref);
  if (cached) return cached;

  try {
    const key = ref.slice(IDB_PREFIX.length);
    const db = await openMediaDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!blob) return null;
    const objectUrl = URL.createObjectURL(blob);
    resolvedObjectUrls.set(ref, objectUrl);
    return objectUrl;
  } catch {
    return null;
  }
}

export function isLocalMediaRef(src?: string): boolean {
  return Boolean(src && src.startsWith(IDB_PREFIX));
}

export function useResolvedMedia(src?: string): string {
  const isIdb = isLocalMediaRef(src);
  const [url, setUrl] = useState<string>(() => {
    if (!src) return '';
    if (!isIdb) return src;
    return resolvedObjectUrls.get(src) || '';
  });

  useEffect(() => {
    let active = true;
    if (!src) {
      setUrl('');
      return;
    }
    if (!src.startsWith(IDB_PREFIX)) {
      setUrl(src);
      return;
    }
    const cached = resolvedObjectUrls.get(src);
    if (cached) {
      setUrl(cached);
      return;
    }
    setUrl('');
    void getLocalMediaUrl(src).then((resolved) => {
      if (active && resolved) setUrl(resolved);
    });
    return () => {
      active = false;
    };
  }, [src]);

  return url;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
