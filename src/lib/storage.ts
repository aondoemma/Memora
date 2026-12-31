import { SAMPLE_ALBUMS, SAMPLE_PHOTOS } from "../data/sampleLibrary";
import type { AlbumRecord, ChatThread, PhotoRecord } from "../types";

const DB_NAME = "lensroll_library_v1";
const DB_VERSION = 3;
const STORE_PHOTOS = "photos";
const STORE_ALBUMS = "albums";
const STORE_META = "meta";
const STORE_VIDEOS = "videos";
const STORE_CHATS = "chatThreads";

const RECENT_SEARCHES_KEY = "lensroll_recent_searches";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        db.createObjectStore(STORE_PHOTOS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_ALBUMS)) {
        db.createObjectStore(STORE_ALBUMS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORE_VIDEOS)) {
        db.createObjectStore(STORE_VIDEOS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_CHATS)) {
        db.createObjectStore(STORE_CHATS, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open database"));
  });
}

function getAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function getMeta(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, "readonly");
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => resolve(req.result?.value);
    req.onerror = () => reject(req.error);
  });
}

function putMeta(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, "readwrite");
    tx.objectStore(STORE_META).put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLibrary(): Promise<{
  photos: PhotoRecord[];
  albums: AlbumRecord[];
}> {
  try {
    const db = await openDb();
    const seeded = await getMeta(db, "seeded_v1");

    if (!seeded) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_PHOTOS, STORE_ALBUMS, STORE_META], "readwrite");
        const pStore = tx.objectStore(STORE_PHOTOS);
        const aStore = tx.objectStore(STORE_ALBUMS);
        const mStore = tx.objectStore(STORE_META);
        for (const photo of SAMPLE_PHOTOS) pStore.put(photo);
        for (const album of SAMPLE_ALBUMS) aStore.put(album);
        mStore.put({ key: "seeded_v1", value: true });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    const [photos, albums] = await Promise.all([
      getAllFromStore<PhotoRecord>(db, STORE_PHOTOS),
      getAllFromStore<AlbumRecord>(db, STORE_ALBUMS),
    ]);

    photos.sort((a, b) => b.uploadedAt - a.uploadedAt);
    albums.sort((a, b) => b.createdAt - a.createdAt);
    db.close();
    return { photos, albums };
  } catch (err) {
    console.warn("Falling back to in-memory sample library:", err);
    return {
      photos: [...SAMPLE_PHOTOS],
      albums: [...SAMPLE_ALBUMS],
    };
  }
}

export async function savePhoto(photo: PhotoRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PHOTOS, "readwrite");
      tx.objectStore(STORE_PHOTOS).put(photo);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Unable to persist photo:", err);
  }
}

export async function savePhotosBulk(photos: PhotoRecord[]): Promise<void> {
  if (photos.length === 0) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PHOTOS, "readwrite");
      const store = tx.objectStore(STORE_PHOTOS);
      for (const p of photos) store.put(p);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Unable to persist photos:", err);
  }
}

export async function deletePhotosByIds(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PHOTOS, STORE_VIDEOS], "readwrite");
      const store = tx.objectStore(STORE_PHOTOS);
      const vStore = tx.objectStore(STORE_VIDEOS);
      for (const id of ids) {
        store.delete(id);
        vStore.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Unable to delete photos:", err);
  }
}

export async function saveVideoBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_VIDEOS, "readwrite");
      tx.objectStore(STORE_VIDEOS).put({ id, blob });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function getVideoBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_VIDEOS, "readonly");
      const req = tx.objectStore(STORE_VIDEOS).get(id);
      req.onsuccess = () => resolve(req.result?.blob instanceof Blob ? req.result.blob : null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch (err) {
    console.warn("Unable to read video blob:", err);
    return null;
  }
}

export async function saveAlbum(album: AlbumRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ALBUMS, "readwrite");
      tx.objectStore(STORE_ALBUMS).put(album);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Unable to persist album:", err);
  }
}

export async function deleteAlbumById(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ALBUMS, "readwrite");
      tx.objectStore(STORE_ALBUMS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Unable to delete album:", err);
  }
}

export async function resetDemoLibrary(): Promise<{
  photos: PhotoRecord[];
  albums: AlbumRecord[];
}> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PHOTOS, STORE_ALBUMS, STORE_META, STORE_VIDEOS], "readwrite");
      tx.objectStore(STORE_PHOTOS).clear();
      tx.objectStore(STORE_ALBUMS).clear();
      tx.objectStore(STORE_VIDEOS).clear();
      for (const p of SAMPLE_PHOTOS) tx.objectStore(STORE_PHOTOS).put(p);
      for (const a of SAMPLE_ALBUMS) tx.objectStore(STORE_ALBUMS).put(a);
      tx.objectStore(STORE_META).put({ key: "seeded_v1", value: true });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Unable to reset library:", err);
  }
  return { photos: [...SAMPLE_PHOTOS], albums: [...SAMPLE_ALBUMS] };
}

export function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string").slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): string[] {
  const cleaned = query.trim();
  if (!cleaned) return loadRecentSearches();
  const prev = loadRecentSearches().filter((q) => q.toLowerCase() !== cleaned.toLowerCase());
  const next = [cleaned, ...prev].slice(0, 6);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function clearRecentSearches(): void {
  try {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // ignore
  }
}

export async function loadChatThreads(): Promise<ChatThread[]> {
  try {
    const db = await openDb();
    const threads = await getAllFromStore<ChatThread>(db, STORE_CHATS);
    db.close();
    return threads
      .filter((t) => t && typeof t.id === "string" && Array.isArray(t.messages))
      .sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0));
  } catch (err) {
    console.warn("Unable to load saved chats:", err);
    return [];
  }
}

export async function saveChatThread(thread: ChatThread): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHATS, "readwrite");
      tx.objectStore(STORE_CHATS).put(thread);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Unable to save chat thread:", err);
  }
}

export async function deleteChatThread(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHATS, "readwrite");
      tx.objectStore(STORE_CHATS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn("Unable to delete chat thread:", err);
  }
}

