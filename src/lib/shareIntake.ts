const SHARE_DB_NAME = "memora-shared-intake";
const SHARE_DB_VERSION = 1;
const SHARE_STORE_NAME = "incoming";

export interface IncomingSharedImage {
  id: string;
  file: File;
  title?: string;
  receivedAt: number;
}

function openShareDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB_NAME, SHARE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE_NAME)) {
        db.createObjectStore(SHARE_STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function consumeSharedImages(): Promise<IncomingSharedImage[]> {
  if (typeof indexedDB === "undefined") return [];
  try {
    const db = await openShareDb();
    return await new Promise<IncomingSharedImage[]>((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE_NAME, "readwrite");
      const store = tx.objectStore(SHARE_STORE_NAME);
      const getAllReq = store.getAll();
      let items: IncomingSharedImage[] = [];

      getAllReq.onsuccess = () => {
        const raw = Array.isArray(getAllReq.result) ? getAllReq.result : [];
        items = raw
          .map((entry) => {
            const file =
              entry?.blob instanceof Blob
                ? new File([entry.blob], String(entry.name || "shared-image.jpg"), {
                    type: String(entry.type || entry.blob.type || "image/jpeg"),
                  })
                : entry?.file instanceof File
                  ? entry.file
                  : null;
            if (!file) return null;
            return {
              id: String(entry.id || `shared-${Date.now()}`),
              file,
              title: typeof entry.title === "string" ? entry.title : undefined,
              receivedAt:
                typeof entry.receivedAt === "number" ? entry.receivedAt : Date.now(),
            } as IncomingSharedImage;
          })
          .filter((item): item is IncomingSharedImage => item !== null);
        store.clear();
      };

      tx.oncomplete = () => {
        db.close();
        resolve(items);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
      getAllReq.onerror = () => {
        db.close();
        reject(getAllReq.error);
      };
    });
  } catch (err) {
    console.warn("Could not read incoming shared images:", err);
    return [];
  }
}
