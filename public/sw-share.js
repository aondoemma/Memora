const MEMORA_SHARE_DB = "memora-shared-intake";
const MEMORA_SHARE_VERSION = 1;
const MEMORA_SHARE_STORE = "incoming";

function openMemoraShareDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MEMORA_SHARE_DB, MEMORA_SHARE_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEMORA_SHARE_STORE)) {
        db.createObjectStore(MEMORA_SHARE_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function persistSharedFiles(files, title) {
  if (!files || files.length === 0) return 0;
  const db = await openMemoraShareDb();
  let saved = 0;
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(MEMORA_SHARE_STORE, "readwrite");
      const store = tx.objectStore(MEMORA_SHARE_STORE);
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        if (!file || typeof file.arrayBuffer !== "function") continue;
        if (file.type && !file.type.startsWith("image/")) continue;
        store.put({
          id: `shared-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name || `shared-photo-${i + 1}.jpg`,
          type: file.type || "image/jpeg",
          blob: file,
          title: typeof title === "string" && title.trim() ? title.trim().slice(0, 80) : undefined,
          receivedAt: Date.now(),
        });
        saved += 1;
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
  return saved;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === "POST" && url.pathname === "/api/share-target") {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const title = formData.get("title") || "";
          const candidates = formData.getAll("images");
          const files = candidates.filter((entry) => entry && typeof entry !== "string");
          const count = await persistSharedFiles(files, String(title));
          return Response.redirect(`/?shared=${count > 0 ? count : 1}`, 303);
        } catch (err) {
          return Response.redirect("/?shared=error", 303);
        }
      })()
    );
  }
});
