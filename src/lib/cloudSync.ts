import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from "firebase/firestore";
import { getDownloadURL, ref as storageRef, uploadString } from "firebase/storage";
import { ALL_SCENE_CATEGORIES } from "../types";
import type {
  AlbumRecord,
  ChatMessage,
  ChatThread,
  PhotoRecord,
  SceneCategory,
  SettingType,
  TimeOfDay,
} from "../types";
import { deleteCloudMedia, uploadCloudMedia } from "./api";
import { db, handleFirestoreError, OperationType, storage } from "./firebase";
import { createCloudPreviewPair } from "./imageUtils";

const USE_FIREBASE_STORAGE =
  import.meta.env.VITE_ENABLE_FIREBASE_STORAGE === "true";

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TIME_OF_DAY: TimeOfDay[] = [
  "morning",
  "midday",
  "golden hour",
  "evening",
  "night",
  "indoor",
];
const VALID_SETTINGS: SettingType[] = ["outdoor", "indoor"];

function clampString(val: string | undefined, max: number, fallback = ""): string {
  const cleaned = (val ?? fallback).trim();
  return cleaned.slice(0, max);
}

function safeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  return VALID_ID_RE.test(cleaned) ? cleaned : `id-${Date.now()}`;
}

function normalizeCategory(cat: string): SceneCategory {
  return (ALL_SCENE_CATEGORIES as string[]).includes(cat)
    ? (cat as SceneCategory)
    : "Everyday";
}

function normalizeTimeOfDay(tod: string): TimeOfDay {
  return (VALID_TIME_OF_DAY as string[]).includes(tod) ? (tod as TimeOfDay) : "midday";
}

function normalizeSetting(setting: string): SettingType {
  return (VALID_SETTINGS as string[]).includes(setting) ? (setting as SettingType) : "outdoor";
}

function normalizeColor(hex: string | undefined): string {
  const val = (hex ?? "").trim();
  return HEX_COLOR_RE.test(val) ? val : "#64748B";
}

function normalizeDate(dateStr: string | undefined): string {
  const val = (dateStr ?? "").slice(0, 10);
  return DATE_RE.test(val) ? val : new Date().toISOString().slice(0, 10);
}

function sanitizeTags(tags: string[] | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
    .map((t) => t.trim().slice(0, 60))
    .slice(0, 15);
}

function sanitizeAlbumIds(ids: string[] | undefined): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(
    new Set(
      ids
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        .map((id) => id.trim().slice(0, 128))
    )
  ).slice(0, 30);
}

function isRemoteOrStaticUrl(src: string): boolean {
  return src.startsWith("/") || src.startsWith("https://") || src.startsWith("http://");
}

export interface CloudPhotoDoc {
  id: string;
  ownerId: string;
  title: string;
  imageUrl?: string;
  hasBlob: boolean;
  mimeType: string;
  width: number;
  height: number;
  fileSize: number;
  sceneCategory: SceneCategory;
  sceneDescription: string;
  tags: string[];
  mood: string;
  timeOfDay: TimeOfDay;
  setting: SettingType;
  dominantColor: string;
  favorite: boolean;
  albumIds: string[];
  dateTaken: string;
  uploadedAt: number;
  isSample: boolean;
  analyzed: boolean;
}

const profileSyncInFlight = new Map<string, Promise<void>>();

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const uid = safeId(user.uid);
  const existingPromise = profileSyncInFlight.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const path = `users/${uid}`;
  const ref = doc(db, "users", uid);
  const displayName = clampString(
    user.displayName ?? user.email?.split("@")[0],
    100,
    "Memora User"
  );
  const email = clampString(user.email ?? "", 254);
  const photoURL = clampString(user.photoURL ?? "", 1024);

  if (!email) return;

  const task = (async () => {
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          const payload: Record<string, unknown> = {
            uid,
            displayName,
            email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (photoURL) payload.photoURL = photoURL;
          tx.set(ref, payload);
          return;
        }

        const data = snap.data();
        const needsUpdate =
          data.displayName !== displayName ||
          data.email !== email ||
          (photoURL && data.photoURL !== photoURL);

        if (needsUpdate) {
          const patch: Record<string, unknown> = {
            displayName,
            email,
            updatedAt: serverTimestamp(),
          };
          if (photoURL) patch.photoURL = photoURL;
          tx.update(ref, patch);
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      profileSyncInFlight.delete(uid);
    }
  })();

  profileSyncInFlight.set(uid, task);
  return task;
}

export async function fetchCloudLibrary(
  uid: string,
  maxPhotos = 5000,
  maxAlbums = 500
): Promise<{
  photos: CloudPhotoDoc[];
  albums: AlbumRecord[];
}> {
  const safeUid = safeId(uid);
  const photosPath = `users/${safeUid}/photos`;
  const albumsPath = `users/${safeUid}/albums`;

  const photos: CloudPhotoDoc[] = [];
  const albums: AlbumRecord[] = [];
  const targetPhotos = Math.max(1, Math.min(5000, Math.floor(maxPhotos)));
  const targetAlbums = Math.max(1, Math.min(500, Math.floor(maxAlbums)));

  try {
    let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    while (photos.length < targetPhotos) {
      const pageSize = Math.min(250, targetPhotos - photos.length);
      const q: Query<DocumentData> = lastDoc
        ? query(
            collection(db, "users", safeUid, "photos"),
            where("ownerId", "==", safeUid),
            startAfter(lastDoc),
            limit(pageSize)
          )
        : query(
            collection(db, "users", safeUid, "photos"),
            where("ownerId", "==", safeUid),
            limit(pageSize)
          );
      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      if (snap.empty) break;
      for (const d of snap.docs) {
        photos.push(d.data() as CloudPhotoDoc);
      }
      lastDoc = snap.docs[snap.docs.length - 1];
      if (snap.docs.length < pageSize) break;
    }
    photos.sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, photosPath);
  }

  try {
    let lastAlbumDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    while (albums.length < targetAlbums) {
      const pageSize = Math.min(100, targetAlbums - albums.length);
      const q: Query<DocumentData> = lastAlbumDoc
        ? query(
            collection(db, "users", safeUid, "albums"),
            where("ownerId", "==", safeUid),
            startAfter(lastAlbumDoc),
            limit(pageSize)
          )
        : query(
            collection(db, "users", safeUid, "albums"),
            where("ownerId", "==", safeUid),
            limit(pageSize)
          );
      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      if (snap.empty) break;
      for (const d of snap.docs) {
        const data = d.data();
        albums.push({
          id: String(data.id),
          name: String(data.name ?? "Album"),
          description: String(data.description ?? ""),
          coverPhotoId: typeof data.coverPhotoId === "string" ? data.coverPhotoId : undefined,
          createdAt: typeof data.createdAtMs === "number" ? data.createdAtMs : Date.now(),
        });
      }
      lastAlbumDoc = snap.docs[snap.docs.length - 1];
      if (snap.docs.length < pageSize) break;
    }
    albums.sort((a, b) => b.createdAt - a.createdAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, albumsPath);
  }

  return { photos, albums };
}

export async function fetchPhotoBlob(
  uid: string,
  photoId: string
): Promise<{ dataUrl: string; thumbDataUrl: string } | null> {
  const safeUid = safeId(uid);
  const pid = safeId(photoId);
  const path = `users/${safeUid}/photoBlobs/${pid}`;
  try {
    const snap = await getDoc(doc(db, "users", safeUid, "photoBlobs", pid));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (typeof data.dataUrl === "string" && typeof data.thumbDataUrl === "string") {
      return { dataUrl: data.dataUrl, thumbDataUrl: data.thumbDataUrl };
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

function buildPhotoCreatePayload(
  uid: string,
  photo: PhotoRecord,
  hasBlob: boolean
): Record<string, unknown> {
  const pid = safeId(photo.id);
  const payload: Record<string, unknown> = {
    id: pid,
    ownerId: uid,
    title: clampString(photo.title, 120, "Untitled Photo"),
    hasBlob,
    mimeType: clampString(photo.mimeType, 64, "image/jpeg"),
    width: Math.max(0, Math.min(30000, Math.round(photo.width || 0))),
    height: Math.max(0, Math.min(30000, Math.round(photo.height || 0))),
    fileSize: Math.max(0, Math.min(200000000, Math.round(photo.fileSize || 0))),
    sceneCategory: normalizeCategory(photo.sceneCategory),
    sceneDescription: clampString(photo.sceneDescription, 800, ""),
    tags: sanitizeTags(photo.tags),
    mood: clampString(photo.mood, 60, "calm"),
    timeOfDay: normalizeTimeOfDay(photo.timeOfDay),
    setting: normalizeSetting(photo.setting),
    dominantColor: normalizeColor(photo.dominantColor),
    favorite: Boolean(photo.favorite),
    albumIds: sanitizeAlbumIds(photo.albumIds),
    dateTaken: normalizeDate(photo.dateTaken),
    uploadedAt: Math.max(0, Math.round(photo.uploadedAt || Date.now())),
    isSample: Boolean(photo.isSample),
    analyzed: Boolean(photo.analyzed),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (isRemoteOrStaticUrl(photo.src)) {
    payload.imageUrl = clampString(photo.src, 512);
  }

  return payload;
}

export async function createCloudPhotoWithBlob(
  uid: string,
  photo: PhotoRecord,
  qualityMode: "standard" | "compact" = "standard"
): Promise<boolean> {
  const safeUid = safeId(uid);
  const pid = safeId(photo.id);
  const photoPath = `users/${safeUid}/photos/${pid}`;
  const blobPath = `users/${safeUid}/photoBlobs/${pid}`;

  let hasBlob = false;
  let storageUrl: string | null = null;
  let previewPair: { dataUrl: string; thumbDataUrl: string } | null = null;

  if (!isRemoteOrStaticUrl(photo.src) && photo.src.startsWith("data:")) {
    previewPair = await createCloudPreviewPair(photo.src, qualityMode);
    if (previewPair) {
      // Primary: free-tier Cloudinary via signed server proxy (Pro gets crisp 1920px HD, Free gets compact 1024px)
      const cloudUpload = await uploadCloudMedia(pid, previewPair.dataUrl, qualityMode);
      if (cloudUpload && cloudUpload.url.length <= 512) {
        storageUrl = cloudUpload.url;
        previewPair = null;
      } else if (USE_FIREBASE_STORAGE) {
        try {
          const photoRef = storageRef(storage, `users/${safeUid}/photos/${pid}.jpg`);
          await uploadString(photoRef, previewPair.dataUrl, "data_url", {
            contentType: "image/jpeg",
          });
          const downloadUrl = await getDownloadURL(photoRef);
          if (downloadUrl.length <= 512) {
            storageUrl = downloadUrl;
            previewPair = null; // Stored in Firebase Storage; skip Firestore blob copy
          }
        } catch (storageErr) {
          console.warn("Firebase Storage unavailable, saving preview in Firestore:", storageErr);
        }
      }
    }
    hasBlob = previewPair !== null;
  }

  try {
    const payload = buildPhotoCreatePayload(safeUid, photo, hasBlob);
    if (storageUrl) {
      payload.imageUrl = storageUrl;
    }
    await setDoc(doc(db, "users", safeUid, "photos", pid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, photoPath);
  }

  if (previewPair) {
    try {
      await setDoc(doc(db, "users", safeUid, "photoBlobs", pid), {
        id: pid,
        ownerId: safeUid,
        dataUrl: previewPair.dataUrl,
        thumbDataUrl: previewPair.thumbDataUrl,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, blobPath);
    }
  }

  return hasBlob || Boolean(storageUrl);
}

export async function updateCloudPhotoFavorite(
  uid: string,
  photoId: string,
  favorite: boolean
): Promise<void> {
  const safeUid = safeId(uid);
  const pid = safeId(photoId);
  const path = `users/${safeUid}/photos/${pid}`;
  try {
    await updateDoc(doc(db, "users", safeUid, "photos", pid), {
      favorite: Boolean(favorite),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCloudPhotoAlbums(
  uid: string,
  photoId: string,
  albumIds: string[]
): Promise<void> {
  const safeUid = safeId(uid);
  const pid = safeId(photoId);
  const path = `users/${safeUid}/photos/${pid}`;
  try {
    await updateDoc(doc(db, "users", safeUid, "photos", pid), {
      albumIds: sanitizeAlbumIds(albumIds),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCloudPhotoScene(
  uid: string,
  photo: PhotoRecord
): Promise<void> {
  const safeUid = safeId(uid);
  const pid = safeId(photo.id);
  const path = `users/${safeUid}/photos/${pid}`;
  try {
    await updateDoc(doc(db, "users", safeUid, "photos", pid), {
      title: clampString(photo.title, 120, "Untitled Photo"),
      sceneCategory: normalizeCategory(photo.sceneCategory),
      sceneDescription: clampString(photo.sceneDescription, 800, ""),
      tags: sanitizeTags(photo.tags),
      mood: clampString(photo.mood, 60, "calm"),
      timeOfDay: normalizeTimeOfDay(photo.timeOfDay),
      setting: normalizeSetting(photo.setting),
      dominantColor: normalizeColor(photo.dominantColor),
      analyzed: Boolean(photo.analyzed),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudPhotos(uid: string, ids: string[]): Promise<void> {
  const safeUid = safeId(uid);
  const safeIds: string[] = [];
  for (const rawId of ids) {
    const pid = safeId(rawId);
    safeIds.push(pid);
    try {
      await deleteDoc(doc(db, "users", safeUid, "photos", pid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${safeUid}/photos/${pid}`);
    }
    try {
      await deleteDoc(doc(db, "users", safeUid, "photoBlobs", pid));
    } catch {
      // ignore missing blob doc
    }
  }
  if (safeIds.length > 0) {
    void deleteCloudMedia(safeIds);
  }
}

export async function createCloudAlbum(uid: string, album: AlbumRecord): Promise<void> {
  const safeUid = safeId(uid);
  const aid = safeId(album.id);
  const path = `users/${safeUid}/albums/${aid}`;
  const payload: Record<string, unknown> = {
    id: aid,
    ownerId: safeUid,
    name: clampString(album.name, 80, "Untitled Album"),
    description: clampString(album.description, 300, ""),
    createdAtMs: Math.max(0, Math.round(album.createdAt || Date.now())),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (album.coverPhotoId) {
    payload.coverPhotoId = safeId(album.coverPhotoId);
  }
  try {
    await setDoc(doc(db, "users", safeUid, "albums", aid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudAlbum(uid: string, album: AlbumRecord): Promise<void> {
  const safeUid = safeId(uid);
  const aid = safeId(album.id);
  const path = `users/${safeUid}/albums/${aid}`;
  const patch: Record<string, unknown> = {
    name: clampString(album.name, 80, "Untitled Album"),
    description: clampString(album.description, 300, ""),
    updatedAt: serverTimestamp(),
  };
  if (album.coverPhotoId) {
    patch.coverPhotoId = safeId(album.coverPhotoId);
  }
  try {
    await updateDoc(doc(db, "users", safeUid, "albums", aid), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudAlbum(uid: string, albumId: string): Promise<void> {
  const safeUid = safeId(uid);
  const aid = safeId(albumId);
  const path = `users/${safeUid}/albums/${aid}`;
  try {
    await deleteDoc(doc(db, "users", safeUid, "albums", aid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncLocalLibraryToCloud(
  user: User,
  localPhotos: PhotoRecord[],
  localAlbums: AlbumRecord[],
  onProgress?: (msg: string) => void,
  qualityMode: "standard" | "compact" = "standard",
  maxPhotos = Infinity
): Promise<{ uploadedPhotos: number; uploadedAlbums: number; skippedByLimit: number }> {
  if (!user.emailVerified) {
    throw new Error("Please verify your email address before syncing to the cloud.");
  }
  await ensureUserProfile(user);
  const existingCloud = await fetchCloudLibrary(user.uid, Math.max(100, Math.min(5000, maxPhotos)));
  const cloudPhotoIds = new Set(existingCloud.photos.map((p) => p.id));
  const cloudAlbumIds = new Set(existingCloud.albums.map((a) => a.id));

  let uploadedAlbums = 0;
  for (const album of localAlbums) {
    const aid = safeId(album.id);
    if (cloudAlbumIds.has(aid)) continue;
    onProgress?.(`Backing up album "${album.name}"...`);
    await createCloudAlbum(user.uid, album);
    uploadedAlbums += 1;
  }

  let uploadedPhotos = 0;
  const pendingPhotos = localPhotos.filter(
    (p) => p.mediaType !== "video" && !cloudPhotoIds.has(safeId(p.id))
  );
  const remainingSlots = Math.max(0, maxPhotos - existingCloud.photos.length);
  const toUpload = pendingPhotos.slice(0, remainingSlots);
  const skippedByLimit = Math.max(0, pendingPhotos.length - toUpload.length);

  for (let i = 0; i < toUpload.length; i += 1) {
    const photo = toUpload[i];
    onProgress?.(`Syncing photo ${i + 1} of ${toUpload.length}...`);
    await createCloudPhotoWithBlob(user.uid, photo, qualityMode);
    uploadedPhotos += 1;
  }

  return { uploadedPhotos, uploadedAlbums, skippedByLimit };
}

function sanitizeChatKeywords(keywords: string[] | undefined): string[] {
  if (!Array.isArray(keywords)) return [];
  return Array.from(
    new Set(
      keywords
        .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
        .map((k) => k.trim().toLowerCase().slice(0, 32))
    )
  ).slice(0, 15);
}

function sanitizeMatchedPhotoIds(ids: string[] | undefined): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(
    new Set(
      ids
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        .map((id) => id.trim().slice(0, 128))
    )
  ).slice(0, 12);
}

export async function fetchCloudChats(uid: string): Promise<ChatThread[]> {
  const safeUid = safeId(uid);
  const path = `users/${safeUid}/chats`;
  try {
    const q = query(
      collection(db, "users", safeUid, "chats"),
      where("ownerId", "==", safeUid),
      limit(60)
    );
    const snap = await getDocs(q);
    const threads: ChatThread[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        title: String(data.title ?? "Conversation"),
        summary: String(data.summary ?? ""),
        keywords: sanitizeChatKeywords(data.keywords),
        messageCount: typeof data.messageCount === "number" ? data.messageCount : 0,
        lastMessageAt: typeof data.lastMessageAtMs === "number" ? data.lastMessageAtMs : Date.now(),
        createdAt: typeof data.createdAtMs === "number" ? data.createdAtMs : Date.now(),
        messages: [],
      };
    });
    threads.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    return threads;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchCloudChatMessages(
  uid: string,
  chatId: string
): Promise<ChatMessage[]> {
  const safeUid = safeId(uid);
  const cid = safeId(chatId);
  const path = `users/${safeUid}/chats/${cid}/messages`;
  try {
    const q = query(
      collection(db, "users", safeUid, "chats", cid, "messages"),
      where("ownerId", "==", safeUid),
      limit(120)
    );
    const snap = await getDocs(q);
    const messages: ChatMessage[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        role: data.role === "assistant" ? "assistant" : "user",
        content: String(data.content ?? ""),
        matchedPhotoIds: sanitizeMatchedPhotoIds(data.matchedPhotoIds),
        ...(typeof data.note === "string" && data.note ? { note: data.note } : {}),
        timestamp: typeof data.timestampMs === "number" ? data.timestampMs : Date.now(),
      };
    });
    messages.sort((a, b) => a.timestamp - b.timestamp);
    return messages;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertCloudChatThread(uid: string, thread: ChatThread): Promise<void> {
  const safeUid = safeId(uid);
  const cid = safeId(thread.id);
  const path = `users/${safeUid}/chats/${cid}`;
  const ref = doc(db, "users", safeUid, "chats", cid);

  try {
    const snap = await getDoc(ref);
    const common = {
      title: clampString(thread.title, 120, "New Conversation"),
      summary: clampString(thread.summary, 240, ""),
      keywords: sanitizeChatKeywords(thread.keywords),
      messageCount: Math.max(0, Math.min(5000, Math.round(thread.messageCount || 0))),
      lastMessageAtMs: Math.max(0, Math.round(thread.lastMessageAt || Date.now())),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        id: cid,
        ownerId: safeUid,
        ...common,
        createdAtMs: Math.max(0, Math.round(thread.createdAt || Date.now())),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, common);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveCloudChatMessage(
  uid: string,
  chatId: string,
  message: ChatMessage
): Promise<void> {
  const safeUid = safeId(uid);
  const cid = safeId(chatId);
  const mid = safeId(message.id);
  const path = `users/${safeUid}/chats/${cid}/messages/${mid}`;
  const content = clampString(message.content, 4000, "");
  if (!content) return;

  const payload: Record<string, unknown> = {
    id: mid,
    chatId: cid,
    ownerId: safeUid,
    role: message.role === "assistant" ? "assistant" : "user",
    content,
    matchedPhotoIds: sanitizeMatchedPhotoIds(message.matchedPhotoIds),
    timestampMs: Math.max(0, Math.round(message.timestamp || Date.now())),
    createdAt: serverTimestamp(),
  };
  if (message.note) {
    payload.note = clampString(message.note, 240);
  }

  try {
    await setDoc(doc(db, "users", safeUid, "chats", cid, "messages", mid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCloudChatThread(uid: string, chatId: string): Promise<void> {
  const safeUid = safeId(uid);
  const cid = safeId(chatId);
  const messagesPath = `users/${safeUid}/chats/${cid}/messages`;
  try {
    const q = query(
      collection(db, "users", safeUid, "chats", cid, "messages"),
      where("ownerId", "==", safeUid),
      limit(120)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      await deleteDoc(doc(db, "users", safeUid, "chats", cid, "messages", d.id));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, messagesPath);
  }
  try {
    await deleteDoc(doc(db, "users", safeUid, "chats", cid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${safeUid}/chats/${cid}`);
  }
}

