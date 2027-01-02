import "dotenv/config";
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
    timeout: 25_000,
  },
});

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const SCENE_CATEGORIES = [
  "Coast & Beach",
  "Mountains & Nature",
  "Food & Dining",
  "City & Streets",
  "Indoors & Home",
  "Portraits & People",
  "Pets & Animals",
  "Night & Lights",
  "Architecture",
  "Travel & Transit",
  "Everyday",
];

function extractGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message: "Gemini API access failed. Please verify your API key in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message: "Gemini API rate limit reached. Please wait a moment and try again.",
    };
  }
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: "GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.",
    };
  }
  return {
    status: 500,
    message: raw || "Unable to complete scene analysis.",
  };
}

function parseJsonSafe<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const cleaned = text.trim().replace(/^```json\s*/i, "").replace(/```$/, "").trim();
  return JSON.parse(cleaned) as T;
}

const app = express();
app.use(express.json({ limit: "15mb" }));

// Explicitly serve Android Digital Asset Links (express.static and sendFile ignore dotfiles by default)
app.get("/.well-known/assetlinks.json", (_req, res) => {
  const candidates = [
    path.resolve(__dirname, "public", ".well-known", "assetlinks.json"),
    path.resolve(__dirname, "dist", ".well-known", "assetlinks.json"),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    res.status(404).json({ error: "assetlinks.json not found" });
    return;
  }
  try {
    const content = fs.readFileSync(filePath, "utf8");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.status(200).send(content);
  } catch {
    res.status(500).json({ error: "Could not read assetlinks.json" });
  }
});

// Fallback if Android Share Target POST reaches Express before the service worker activates
app.post("/api/share-target", (_req, res) => {
  res.redirect(303, "/?shared=error");
});

// Lightweight health check for uptime monitors (e.g. UptimeRobot) to keep hosting warm
app.get("/api/health", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ ok: true, service: "memora" });
});

// --- Server-side Auth, Pro Entitlement & Daily Quota Verification ---
type PlanTier = "free" | "pro";

interface ServerLimits {
  cloudPhotosMax: number;
  cloudPreviewQuality: "compact" | "standard";
  aiTagsPerDay: number | null;
  askMessagesPerDay: number | null;
  cloudChatSync: boolean;
  webSearch: boolean;
  smartAlbums: boolean;
  batchReindex: boolean;
  videoExport: boolean;
}

const SERVER_PLAN_LIMITS: Record<PlanTier, ServerLimits> = {
  free: {
    cloudPhotosMax: 100,
    cloudPreviewQuality: "compact",
    aiTagsPerDay: 15,
    askMessagesPerDay: 10,
    cloudChatSync: false,
    webSearch: false,
    smartAlbums: false,
    batchReindex: false,
    videoExport: false,
  },
  pro: {
    cloudPhotosMax: 5000,
    cloudPreviewQuality: "standard",
    aiTagsPerDay: null,
    askMessagesPerDay: null,
    cloudChatSync: true,
    webSearch: true,
    smartAlbums: true,
    batchReindex: true,
    videoExport: true,
  },
};

function readFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID?.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const cfgPath = path.resolve(__dirname, "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as { projectId?: string };
      if (cfg.projectId && cfg.projectId !== "remixed-project-id") {
        return cfg.projectId;
      }
    }
  } catch {
    // ignore missing config
  }
  return "";
}

const FIREBASE_PROJECT_ID = readFirebaseProjectId();
const GOOGLE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let cachedCerts: { map: Record<string, string>; expiresAt: number } | null = null;

async function getGoogleCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAt) {
    return cachedCerts.map;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error("Could not fetch Firebase signing certificates.");
  }
  const map = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get("cache-control") ?? "";
  const match = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = match ? Math.max(60, Number(match[1])) * 1000 : 3600_000;
  cachedCerts = { map, expiresAt: Date.now() + maxAgeMs };
  return map;
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(authHeader: string | undefined): Promise<VerifiedUser | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ") || !FIREBASE_PROJECT_ID) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== "RS256" || !header.kid) return null;

    const certs = await getGoogleCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signatureOk = verifier.verify(cert, Buffer.from(parts[2], "base64url"));
    if (!signatureOk) return null;

    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
      iss?: string;
      aud?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128) return null;
    if (typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== "number" || payload.iat > nowSec + 60) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "",
      emailVerified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}

const DATA_DIR = path.resolve(__dirname, "data");
const USAGE_FILE = path.join(DATA_DIR, "usage-quota.json");
const ENTITLEMENTS_FILE = path.join(DATA_DIR, "pro-entitlements.json");

interface UsageEntry {
  date: string;
  aiTags: number;
  askMessages: number;
}

interface EntitlementEntry {
  email: string;
  reference: string;
  cycle: "monthly" | "yearly";
  verifiedAt: number;
  expiresAt: number;
}

function readJsonStore<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStore(filePath: string, data: unknown): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), "utf8");
    fs.renameSync(tmp, filePath);
  } catch {
    // Fallback to in-memory store if filesystem is read-only
  }
}

const usageStore: Record<string, UsageEntry> = readJsonStore<Record<string, UsageEntry>>(
  USAGE_FILE,
  {}
);
const entitlementStore: Record<string, EntitlementEntry> = readJsonStore<
  Record<string, EntitlementEntry>
>(ENTITLEMENTS_FILE, {});

function serverTodayKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function pruneOldUsage(today: string): void {
  const keys = Object.keys(usageStore);
  if (keys.length < 500) return;
  for (const k of keys) {
    if (usageStore[k]?.date !== today) {
      delete usageStore[k];
    }
  }
}

function getClientQuotaKey(req: express.Request, user: VerifiedUser | null): string {
  if (user?.uid) return `uid:${user.uid}`;
  const fwd = req.headers["x-forwarded-for"];
  const rawIp =
    typeof fwd === "string"
      ? fwd.split(",")[0].trim()
      : Array.isArray(fwd) && fwd[0]
        ? String(fwd[0]).trim()
        : req.socket.remoteAddress || "unknown";
  const hash = crypto.createHash("sha256").update(rawIp).digest("hex").slice(0, 24);
  return `ip:${hash}`;
}

function getUsage(quotaKey: string): UsageEntry {
  const today = serverTodayKey();
  const existing = usageStore[quotaKey];
  if (!existing || existing.date !== today) {
    const fresh: UsageEntry = { date: today, aiTags: 0, askMessages: 0 };
    usageStore[quotaKey] = fresh;
    return { ...fresh };
  }
  return { ...existing };
}

function reserveQuota(
  quotaKey: string,
  field: "aiTags" | "askMessages",
  plan: PlanTier
): { ok: boolean; usage: UsageEntry; limit: number | null } {
  const today = serverTodayKey();
  pruneOldUsage(today);
  const current = getUsage(quotaKey);
  const limitVal =
    field === "aiTags"
      ? SERVER_PLAN_LIMITS[plan].aiTagsPerDay
      : SERVER_PLAN_LIMITS[plan].askMessagesPerDay;

  if (limitVal !== null && current[field] >= limitVal) {
    return { ok: false, usage: current, limit: limitVal };
  }

  const next: UsageEntry = {
    ...current,
    date: today,
    [field]: current[field] + 1,
  };
  usageStore[quotaKey] = next;
  writeJsonStore(USAGE_FILE, usageStore);
  return { ok: true, usage: { ...next }, limit: limitVal };
}

function rollbackQuota(quotaKey: string, field: "aiTags" | "askMessages"): void {
  const current = getUsage(quotaKey);
  if (current[field] > 0) {
    const next: UsageEntry = { ...current, [field]: current[field] - 1 };
    usageStore[quotaKey] = next;
    writeJsonStore(USAGE_FILE, usageStore);
  }
}

function resolveServerPlan(user: VerifiedUser | null): PlanTier {
  if (!user?.email || !user.emailVerified) return "free";
  const email = user.email.trim().toLowerCase();

  const envAllow = (process.env.PRO_USER_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (envAllow.includes(email)) {
    return "pro";
  }

  const ent = entitlementStore[email];
  if (ent && ent.expiresAt > Date.now()) {
    return "pro";
  }
  return "free";
}

function recordVerifiedProEntitlement(
  email: string,
  reference: string,
  cycle: "monthly" | "yearly"
): void {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return;
  const existing = entitlementStore[cleanEmail];
  if (existing && existing.reference === reference) return;
  const durationMs =
    cycle === "yearly" ? 370 * 24 * 60 * 60 * 1000 : 32 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const baseStart = existing && existing.expiresAt > now ? existing.expiresAt : now;
  entitlementStore[cleanEmail] = {
    email: cleanEmail,
    reference,
    cycle,
    verifiedAt: now,
    expiresAt: baseStart + durationMs,
  };
  writeJsonStore(ENTITLEMENTS_FILE, entitlementStore);
}

app.get("/api/plan/status", async (req, res) => {
  const user = await verifyFirebaseIdToken(req.headers.authorization);
  const plan = resolveServerPlan(user);
  const quotaKey = getClientQuotaKey(req, user);
  const usage = getUsage(quotaKey);
  res.setHeader("Cache-Control", "no-store");
  res.json({
    plan,
    isPro: plan === "pro",
    authenticated: Boolean(user),
    usage,
    limits: SERVER_PLAN_LIMITS[plan],
  });
});

// --- Server-side Cloudinary Media Proxy (no credit card required, zero client secrets) ---
const SAFE_MEDIA_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const ALLOWED_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? "";
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() ?? "";
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() ?? "";
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

function signCloudinaryParams(
  params: Record<string, string>,
  apiSecret: string
): string {
  const serialized = Object.keys(params)
    .sort()
    .filter((k) => params[k] !== "")
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto.createHash("sha1").update(`${serialized}${apiSecret}`).digest("hex");
}

app.post("/api/media/upload", async (req, res) => {
  try {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user || !user.emailVerified) {
      res.status(401).json({ error: "Please sign in with a verified account to back up photos." });
      return;
    }

    const cfg = getCloudinaryConfig();
    if (!cfg) {
      res.status(503).json({
        error: "Cloud photo storage is not configured yet.",
        configured: false,
      });
      return;
    }

    const { photoId, dataUrl, requestedQuality } = req.body ?? {};
    if (typeof photoId !== "string" || !SAFE_MEDIA_ID_RE.test(photoId)) {
      res.status(400).json({ error: "Invalid photo ID." });
      return;
    }
    if (typeof dataUrl !== "string" || dataUrl.length > 9_000_000 || !ALLOWED_DATA_IMAGE_RE.test(dataUrl)) {
      res.status(400).json({ error: "Invalid or oversized image payload." });
      return;
    }

    const safeUid = user.uid.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
    if (!safeUid) {
      res.status(401).json({ error: "Invalid user identity." });
      return;
    }

    // Enforce quality strictly by server-verified plan tier (Free: compact, Pro: standard HD)
    const plan = resolveServerPlan(user);
    const effectiveQuality: "compact" | "standard" =
      plan === "pro" && requestedQuality !== "compact" ? "standard" : "compact";
    const transformation =
      effectiveQuality === "standard"
        ? "c_limit,w_1920,h_1920,q_auto:good,f_auto"
        : "c_limit,w_1024,h_1024,q_auto:eco,f_auto";

    const publicId = `memora/${safeUid}/${photoId}`;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signParams: Record<string, string> = {
      invalidate: "true",
      overwrite: "true",
      public_id: publicId,
      timestamp,
      transformation,
    };
    const signature = signCloudinaryParams(signParams, cfg.apiSecret);

    const form = new FormData();
    form.append("file", dataUrl);
    form.append("api_key", cfg.apiKey);
    form.append("timestamp", timestamp);
    form.append("public_id", publicId);
    form.append("overwrite", "true");
    form.append("invalidate", "true");
    form.append("transformation", transformation);
    form.append("signature", signature);

    const uploadRes = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/upload`,
      {
        method: "POST",
        body: form,
      }
    );
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      secure_url?: string;
      error?: { message?: string };
    };
    if (!uploadRes.ok || typeof uploadJson.secure_url !== "string") {
      console.error("Cloudinary upload failed:", uploadRes.status, uploadJson.error?.message);
      res.status(502).json({
        error: "Could not upload image to cloud storage right now.",
      });
      return;
    }

    const url = uploadJson.secure_url;
    if (!url.startsWith("https://") || url.length > 512) {
      res.status(502).json({ error: "Cloud storage returned an unexpected image URL." });
      return;
    }

    res.json({
      ok: true,
      url,
      plan,
      quality: effectiveQuality,
      cloudPhotosMax: SERVER_PLAN_LIMITS[plan].cloudPhotosMax,
    });
  } catch (err) {
    console.error("Error in /api/media/upload:", err);
    res.status(500).json({ error: "Unable to upload photo right now." });
  }
});

app.post("/api/media/delete", async (req, res) => {
  try {
    const user = await verifyFirebaseIdToken(req.headers.authorization);
    if (!user || !user.emailVerified) {
      res.status(401).json({ error: "Sign in with a verified account to delete cloud media." });
      return;
    }

    const cfg = getCloudinaryConfig();
    if (!cfg) {
      res.json({ ok: true, deleted: 0, skipped: true });
      return;
    }

    const rawIds = req.body?.ids;
    if (!Array.isArray(rawIds)) {
      res.status(400).json({ error: "Missing photo IDs." });
      return;
    }

    const safeUid = user.uid.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
    const ids = rawIds
      .filter((id): id is string => typeof id === "string" && SAFE_MEDIA_ID_RE.test(id))
      .slice(0, 50);

    let deleted = 0;
    await Promise.all(
      ids.map(async (photoId) => {
        try {
          const publicId = `memora/${safeUid}/${photoId}`;
          const timestamp = String(Math.floor(Date.now() / 1000));
          const signParams: Record<string, string> = {
            invalidate: "true",
            public_id: publicId,
            timestamp,
          };
          const signature = signCloudinaryParams(signParams, cfg.apiSecret);
          const form = new FormData();
          form.append("public_id", publicId);
          form.append("api_key", cfg.apiKey);
          form.append("timestamp", timestamp);
          form.append("invalidate", "true");
          form.append("signature", signature);
          const delRes = await fetch(
            `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/destroy`,
            { method: "POST", body: form }
          );
          if (delRes.ok) deleted += 1;
        } catch {
          // best-effort cleanup
        }
      })
    );

    res.json({ ok: true, deleted });
  } catch (err) {
    console.error("Error in /api/media/delete:", err);
    res.status(500).json({ error: "Unable to delete cloud media." });
  }
});

app.post("/api/analyze-photo", async (req, res) => {
  let reservedKey: string | null = null;
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.",
      });
      return;
    }

    const { imageBase64, mimeType } = req.body ?? {};
    if (typeof imageBase64 !== "string" || imageBase64.length === 0) {
      res.status(400).json({ error: "Missing image data." });
      return;
    }
    if (imageBase64.length > 12_000_000) {
      res.status(413).json({ error: "Image payload is too large. Please upload a smaller image." });
      return;
    }

    const user = await verifyFirebaseIdToken(req.headers.authorization);
    const plan = resolveServerPlan(user);
    const quotaKey = getClientQuotaKey(req, user);
    const quota = reserveQuota(quotaKey, "aiTags", plan);
    if (!quota.ok) {
      res.status(429).json({
        error: `Daily AI tagging limit reached (${quota.limit}/${quota.limit}). Upgrade to Memora Pro for unlimited tagging.`,
        code: "PLAN_LIMIT_AI_TAGS",
        usage: quota.usage,
        limit: quota.limit,
      });
      return;
    }
    reservedKey = quotaKey;

    const safeMime =
      typeof mimeType === "string" && ALLOWED_MIME_TYPES.has(mimeType) ? mimeType : "image/jpeg";
    const base64Data = imageBase64.includes(",")
      ? imageBase64.slice(imageBase64.indexOf(",") + 1)
      : imageBase64;

    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      store: false,
      system_instruction:
        "You are a fast photo scene indexer. Inspect the image and return concise, accurate scene metadata for search. Choose sceneCategory strictly from the enum. Keep descriptions short (1 sentence) and tags practical.",
      generation_config: { thinking_level: "minimal" },
      input: [
        {
          type: "image",
          mime_type: safeMime,
          data: base64Data,
        },
        {
          type: "text",
          text: "Analyze this photo's scene, setting, lighting, dominant color, objects, and atmosphere for a personal photo organizer.",
        },
      ],
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: {
              type: "string",
              description: "Short natural 2 to 5 word title for the photo.",
            },
            sceneCategory: {
              type: "string",
              enum: SCENE_CATEGORIES,
              description: "Best fitting primary scene category.",
            },
            sceneDescription: {
              type: "string",
              description: "Concise 1 to 2 sentence natural description of the visible scene and lighting.",
            },
            tags: {
              type: "array",
              items: { type: "string" },
              description: "6 to 10 lowercase single or two-word searchable visual tags (objects, environment, weather, lighting, colors, mood).",
            },
            mood: {
              type: "string",
              description: "One lowercase word describing the atmosphere, such as warm, serene, crisp, cozy, moody, or vibrant.",
            },
            timeOfDay: {
              type: "string",
              enum: ["morning", "midday", "golden hour", "evening", "night", "indoor"],
              description: "Best estimate of lighting time of day.",
            },
            setting: {
              type: "string",
              enum: ["outdoor", "indoor"],
              description: "Whether the photo is primarily outdoors or indoors.",
            },
            dominantColor: {
              type: "string",
              description: "Single hex color code representing the dominant palette tone, e.g. #D98A4E.",
            },
          },
          required: [
            "title",
            "sceneCategory",
            "sceneDescription",
            "tags",
            "mood",
            "timeOfDay",
            "setting",
            "dominantColor",
          ],
        },
      },
    });

    const parsed = parseJsonSafe<{
      title?: string;
      sceneCategory?: string;
      sceneDescription?: string;
      tags?: string[];
      mood?: string;
      timeOfDay?: string;
      setting?: string;
      dominantColor?: string;
    }>(interaction.output_text, {});

    const cleanCategory =
      typeof parsed.sceneCategory === "string" && SCENE_CATEGORIES.includes(parsed.sceneCategory)
        ? parsed.sceneCategory
        : "Everyday";

    const cleanColor =
      typeof parsed.dominantColor === "string" && /^#[0-9A-Fa-f]{6}$/.test(parsed.dominantColor)
        ? parsed.dominantColor
        : "#64748B";

    const cleanTags = Array.isArray(parsed.tags)
      ? parsed.tags
          .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          .map((t) => t.trim().toLowerCase())
          .slice(0, 12)
      : [];

    res.json({
      title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim() : "Untitled Photo",
      sceneCategory: cleanCategory,
      sceneDescription:
        typeof parsed.sceneDescription === "string" ? parsed.sceneDescription.trim() : "",
      tags: cleanTags,
      mood: typeof parsed.mood === "string" && parsed.mood.trim() ? parsed.mood.trim().toLowerCase() : "calm",
      timeOfDay:
        typeof parsed.timeOfDay === "string" &&
        ["morning", "midday", "golden hour", "evening", "night", "indoor"].includes(parsed.timeOfDay)
          ? parsed.timeOfDay
          : "midday",
      setting: parsed.setting === "indoor" ? "indoor" : "outdoor",
      dominantColor: cleanColor,
      usage: quota.usage,
    });
  } catch (err) {
    if (reservedKey) rollbackQuota(reservedKey, "aiTags");
    console.error("Error analyzing photo:", err);
    const { status, message } = extractGeminiError(err);
    res.status(status).json({ error: message });
  }
});

app.post("/api/search-scenes", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.",
      });
      return;
    }

    const { query, photos } = req.body ?? {};
    if (typeof query !== "string" || query.trim().length === 0) {
      res.status(400).json({ error: "Search query is required." });
      return;
    }
    if (query.length > 300) {
      res.status(400).json({ error: "Search query is too long." });
      return;
    }
    if (!Array.isArray(photos) || photos.length === 0) {
      res.json({ matches: [], suggestions: [] });
      return;
    }

    const validPhotos = photos.slice(0, 500).map((p: Record<string, unknown>) => ({
      id: String(p.id ?? ""),
      title: String(p.title ?? "").slice(0, 80),
      sceneCategory: String(p.sceneCategory ?? "").slice(0, 40),
      sceneDescription: String(p.sceneDescription ?? "").slice(0, 260),
      tags: Array.isArray(p.tags)
        ? p.tags.slice(0, 12).map((t) => String(t).slice(0, 32))
        : [],
      mood: String(p.mood ?? "").slice(0, 30),
      timeOfDay: String(p.timeOfDay ?? "").slice(0, 24),
      setting: String(p.setting ?? "").slice(0, 16),
    }));

    const validIds = new Set(validPhotos.map((p) => p.id));

    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      store: false,
      system_instruction:
        "You are a semantic scene search engine for a personal photo gallery. Given a natural language search query and an index of photos, return only genuinely relevant photo IDs ranked best-match first, with a brief natural-language reason (max 10 words) explaining why each matches the query. Think semantically (e.g., 'cozy' matches warm indoor reading rooms or coffee; 'sunset' matches golden hour beaches; 'rain' matches wet streets with umbrellas). Return an empty matches array if nothing actually fits. Also return 2 to 4 short clickable follow-up scene search suggestions inspired by the library.",
      generation_config: { thinking_level: "minimal" },
      input: JSON.stringify({
        query: query.trim(),
        library: validPhotos,
      }),
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            matches: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string", description: "Exact photo id from the library." },
                  reason: {
                    type: "string",
                    description: "Short plain-language reason why this photo matches (max 10 words).",
                  },
                  relevance: {
                    type: "number",
                    description: "Relevance score from 0 to 1.",
                  },
                },
                required: ["id", "reason", "relevance"],
              },
            },
            suggestions: {
              type: "array",
              items: { type: "string" },
              description: "2 to 4 short related scene search phrases (2 to 4 words each).",
            },
          },
          required: ["matches", "suggestions"],
        },
      },
    });

    const parsed = parseJsonSafe<{
      matches?: Array<{ id?: string; reason?: string; relevance?: number }>;
      suggestions?: string[];
    }>(interaction.output_text, { matches: [], suggestions: [] });

    const seen = new Set<string>();
    const matches = (Array.isArray(parsed.matches) ? parsed.matches : [])
      .filter(
        (m): m is { id: string; reason?: string; relevance?: number } =>
          typeof m?.id === "string" && validIds.has(m.id) && !seen.has(m.id)
      )
      .map((m) => {
        seen.add(m.id);
        return {
          id: m.id,
          reason: typeof m.reason === "string" ? m.reason.trim().slice(0, 80) : "Matches scene description",
          relevance: typeof m.relevance === "number" ? Math.max(0, Math.min(1, m.relevance)) : 0.7,
        };
      });

    const suggestions = (Array.isArray(parsed.suggestions) ? parsed.suggestions : [])
      .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      .map((s) => s.trim())
      .slice(0, 4);

    res.json({ matches, suggestions });
  } catch (err) {
    console.error("Error searching scenes:", err);
    const { status, message } = extractGeminiError(err);
    res.status(status).json({ error: message });
  }
});

app.post("/api/generate-smart-albums", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.",
      });
      return;
    }

    const user = await verifyFirebaseIdToken(req.headers.authorization);
    const plan = resolveServerPlan(user);
    if (plan !== "pro") {
      res.status(403).json({
        error: "Smart Organize albums is a Memora Pro feature.",
        code: "PLAN_PRO_REQUIRED",
        feature: "smart-albums",
      });
      return;
    }

    const { photos, existingAlbumNames } = req.body ?? {};
    if (!Array.isArray(photos) || photos.length < 2) {
      res.json({ suggestions: [] });
      return;
    }

    const validPhotos = photos.slice(0, 400).map((p: Record<string, unknown>) => ({
      id: String(p.id ?? ""),
      title: String(p.title ?? "").slice(0, 80),
      sceneCategory: String(p.sceneCategory ?? "").slice(0, 40),
      sceneDescription: String(p.sceneDescription ?? "").slice(0, 220),
      tags: Array.isArray(p.tags)
        ? p.tags.slice(0, 10).map((t) => String(t).slice(0, 28))
        : [],
      mood: String(p.mood ?? "").slice(0, 28),
      timeOfDay: String(p.timeOfDay ?? "").slice(0, 24),
      setting: String(p.setting ?? "").slice(0, 16),
      dateTaken: String(p.dateTaken ?? "").slice(0, 16),
    }));

    const validIds = new Set(validPhotos.map((p) => p.id));
    const existingList = Array.isArray(existingAlbumNames)
      ? existingAlbumNames.slice(0, 40).map((n) => String(n).slice(0, 60))
      : [];

    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      store: false,
      system_instruction:
        "You curate thoughtful, cohesive photo albums for a mobile gallery app called Memora. Group the provided photos into 2 to 4 smart albums based on shared themes, lighting, outdoor/indoor atmosphere, events, or dates. Each album must have at least 2 photos using exact photo IDs from the input. Give each album a warm, concise human title (2 to 4 words) and avoid duplicating existing album names.",
      generation_config: { thinking_level: "minimal" },
      input: JSON.stringify({
        existingAlbums: existingList,
        library: validPhotos,
      }),
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            suggestions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string", description: "Short curated album title (2 to 4 words)." },
                  description: { type: "string", description: "One crisp sentence describing why these photos belong together." },
                  theme: { type: "string", description: "Short 1 to 2 word theme such as Golden Hour, Outdoors, Cozy, or Travel." },
                  photoIds: {
                    type: "array",
                    items: { type: "string" },
                    description: "Exact photo IDs belonging to this smart album (at least 2).",
                  },
                },
                required: ["name", "description", "theme", "photoIds"],
              },
            },
          },
          required: ["suggestions"],
        },
      },
    });

    const parsed = parseJsonSafe<{
      suggestions?: Array<{
        name?: string;
        description?: string;
        theme?: string;
        photoIds?: string[];
      }>;
    }>(interaction.output_text, { suggestions: [] });

    const existingLower = new Set(existingList.map((n) => n.toLowerCase()));
    const suggestions = (Array.isArray(parsed.suggestions) ? parsed.suggestions : [])
      .map((s) => {
        const cleanIds = Array.from(
          new Set(
            (Array.isArray(s.photoIds) ? s.photoIds : []).filter(
              (id): id is string => typeof id === "string" && validIds.has(id)
            )
          )
        );
        return {
          name: typeof s.name === "string" ? s.name.trim().slice(0, 48) : "",
          description: typeof s.description === "string" ? s.description.trim().slice(0, 140) : "",
          theme: typeof s.theme === "string" ? s.theme.trim().slice(0, 28) : "Theme",
          photoIds: cleanIds,
        };
      })
      .filter((s) => s.name && s.photoIds.length >= 2 && !existingLower.has(s.name.toLowerCase()))
      .slice(0, 4);

    res.json({ suggestions });
  } catch (err) {
    console.error("Error generating smart albums:", err);
    const { status, message } = extractGeminiError(err);
    res.status(status).json({ error: message });
  }
});

app.post("/api/assistant-chat", async (req, res) => {
  let reservedKey: string | null = null;
  let streaming = false;
  const emit = (payload: Record<string, unknown>) => {
    if (streaming && !res.writableEnded) {
      res.write(`${JSON.stringify(payload)}\n`);
    }
  };

  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.",
      });
      return;
    }

    const { message, history, photos, pastChats, useWebSearch, stream } = req.body ?? {};
    if (typeof message !== "string" || !message.trim()) {
      res.status(400).json({ error: "Message is required." });
      return;
    }
    if (message.length > 600) {
      res.status(400).json({ error: "Message is too long." });
      return;
    }

    const user = await verifyFirebaseIdToken(req.headers.authorization);
    const plan = resolveServerPlan(user);
    const wantsSearch = useWebSearch === true;

    if (wantsSearch && plan !== "pro") {
      res.status(403).json({
        error: "Web Search mode is a Memora Pro feature.",
        code: "PLAN_PRO_REQUIRED",
        feature: "web-search",
      });
      return;
    }

    const quotaKey = getClientQuotaKey(req, user);
    const quota = reserveQuota(quotaKey, "askMessages", plan);
    if (!quota.ok) {
      res.status(429).json({
        error: `Daily Ask Memora limit reached (${quota.limit}/${quota.limit}). Upgrade to Memora Pro for unlimited chat.`,
        code: "PLAN_LIMIT_ASK",
        usage: quota.usage,
        limit: quota.limit,
      });
      return;
    }
    reservedKey = quotaKey;

    if (stream === true) {
      streaming = true;
      res.status(200);
      res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();
      emit({ type: "status", phase: "memories", text: "Looking through your memories..." });
    }

    const validPhotos = (Array.isArray(photos) ? photos : [])
      .slice(0, 140)
      .map((p: Record<string, unknown>) => ({
        id: String(p.id ?? ""),
        title: String(p.title ?? "").slice(0, 80),
        sceneCategory: String(p.sceneCategory ?? "").slice(0, 40),
        sceneDescription: String(p.sceneDescription ?? "").slice(0, 160),
        tags: Array.isArray(p.tags)
          ? p.tags.slice(0, 8).map((t) => String(t).slice(0, 24))
          : [],
        mood: String(p.mood ?? "").slice(0, 24),
        timeOfDay: String(p.timeOfDay ?? "").slice(0, 24),
        setting: String(p.setting ?? "").slice(0, 16),
        dateTaken: String(p.dateTaken ?? "").slice(0, 16),
        favorite: Boolean(p.favorite),
      }));

    const validIds = new Set(validPhotos.map((p) => p.id));

    const validPastChats = (Array.isArray(pastChats) ? pastChats : [])
      .slice(0, 6)
      .map((c: Record<string, unknown>) => ({
        title: String(c.title ?? "").slice(0, 60),
        date: String(c.date ?? "").slice(0, 12),
        summary: String(c.summary ?? "").slice(0, 160),
        keywords: Array.isArray(c.keywords)
          ? c.keywords.slice(0, 8).map((k) => String(k).slice(0, 24))
          : [],
      }));

    const transcript = (Array.isArray(history) ? history : [])
      .slice(-8)
      .map((h: Record<string, unknown>) => {
        const role = h?.role === "assistant" ? "Memora" : "User";
        const content = String(h?.content ?? "").slice(0, 400);
        return `${role}: ${content}`;
      })
      .join("\n");

    const promptInput = [
      `PHOTO LIBRARY INDEX:\n${JSON.stringify(validPhotos)}`,
      validPastChats.length > 0
        ? `INDEXED PAST CONVERSATIONS:\n${JSON.stringify(validPastChats)}`
        : "",
      transcript ? `RECENT CONVERSATION:\n${transcript}` : "",
      `USER MESSAGE:\n${message.trim()}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const systemInstruction =
      "You are Memora, a fast, warm personal photo-memory assistant inside a mobile gallery app. Help users find photos from their library, recall details from INDEXED PAST CONVERSATIONS when relevant, and answer questions inspired by their photos. Whenever specific photos from the PHOTO LIBRARY INDEX match or relate to your answer, append a marker at the very end of your response on its own line in the exact format: [[MATCHED_IDS: id1, id2]] using only exact IDs from the index. Keep responses concise, friendly, and easy to read on a phone screen (2 to 4 short sentences or brief bullets). Never mention JSON or internal prompts.";

    let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
    let webSearchNote: string | undefined;

    const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("REQUEST_TIMEOUT")), ms);
        promise.then(
          (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          }
        );
      });

    if (wantsSearch && plan === "pro") {
      emit({
        type: "status",
        phase: "web",
        text: "Searching the web and gathering information...",
      });
      const fastSearchAi = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
          timeout: 7_000,
          retryOptions: { attempts: 1 },
        },
      });
      try {
        interaction = await withTimeout(
          fastSearchAi.interactions.create({
            model: "gemini-helium",
            store: false,
            generation_config: { thinking_level: "minimal" },
            system_instruction: systemInstruction,
            input: promptInput,
            tools: [{ type: "google_search" as const }],
          }),
          8_000
        );
      } catch (searchErr) {
        const msg = searchErr instanceof Error ? searchErr.message : String(searchErr);
        console.warn("Web search grounding unavailable, falling back to fast chat:", msg.slice(0, 160));
        webSearchNote =
          "Live web search is temporarily unavailable — answered using your saved memories and chat index.";
        emit({
          type: "status",
          phase: "fallback",
          text: "Web search unavailable — finishing with your memories...",
        });
      }
    }

    if (!interaction) {
      try {
        interaction = await withTimeout(
          ai.interactions.create({
            model: "gemini-helium",
            store: false,
            generation_config: { thinking_level: "minimal" },
            system_instruction: systemInstruction,
            input: promptInput,
          }),
          12_000
        );
      } catch (primaryErr) {
        console.warn("Primary chat model failed, falling back to gemini-3.5-flash-lite:", primaryErr);
        interaction = await withTimeout(
          ai.interactions.create({
            model: "gemini-3.5-flash-lite",
            store: false,
            generation_config: { thinking_level: "minimal" },
            system_instruction: systemInstruction,
            input: promptInput,
          }),
          10_000
        );
      }
    }

    const rawText = interaction.output_text?.trim() ?? "";
    const matchedIds: string[] = [];
    const markerRegex = /\[\[MATCHED_IDS:\s*([^\]]*)\]\]/i;
    const match = rawText.match(markerRegex);
    if (match && match[1]) {
      const candidates = match[1]
        .split(",")
        .map((id) => id.trim())
        .filter((id) => id.length > 0 && validIds.has(id));
      for (const id of candidates) {
        if (!matchedIds.includes(id)) matchedIds.push(id);
      }
    }

    const cleanReply = rawText.replace(markerRegex, "").trim();

    const sourcesByUrl = new Map<string, { url: string; title: string }>();
    for (const step of interaction.steps ?? []) {
      if (step.type === "model_output") {
        for (const block of step.content ?? []) {
          if (block.type === "text") {
            for (const ann of block.annotations ?? []) {
              if (ann.type === "url_citation" && ann.url && !sourcesByUrl.has(ann.url)) {
                let fallbackTitle = ann.url;
                try {
                  fallbackTitle = new URL(ann.url).hostname.replace(/^www\./, "");
                } catch {
                  // ignore
                }
                sourcesByUrl.set(ann.url, {
                  url: ann.url,
                  title: ann.title ? String(ann.title).slice(0, 60) : fallbackTitle,
                });
              }
            }
          }
        }
      }
    }

    const body = {
      reply: cleanReply || "I couldn't find a clear answer for that. Try asking about one of your scenes or photos.",
      matchedPhotoIds: matchedIds.slice(0, 8),
      sources: Array.from(sourcesByUrl.values()).slice(0, 4),
      ...(webSearchNote ? { webSearchNote } : {}),
      usage: quota.usage,
    };

    if (streaming) {
      emit({ type: "result", ...body });
      res.end();
    } else {
      res.json(body);
    }
  } catch (err) {
    if (reservedKey) rollbackQuota(reservedKey, "askMessages");
    console.error("Error in assistant chat:", err);
    const { status, message } = extractGeminiError(err);
    if (streaming) {
      emit({ type: "error", status, error: message });
      res.end();
    } else {
      res.status(status).json({ error: message });
    }
  }
});

// Paystack web billing routes (safe server-side secret handling; no live charge until env vars are configured)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.get("/api/paystack/status", (_req, res) => {
  const configured = Boolean(process.env.PAYSTACK_SECRET_KEY?.trim());
  const monthlyPlanReady = Boolean(process.env.PAYSTACK_PLAN_MONTHLY?.trim());
  const yearlyPlanReady = Boolean(process.env.PAYSTACK_PLAN_YEARLY?.trim());
  res.json({ configured, monthlyPlanReady, yearlyPlanReady });
});

app.post("/api/paystack/initialize", async (req, res) => {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) {
    res.status(503).json({
      error: "Paystack checkout isn't activated yet. Add PAYSTACK_SECRET_KEY on Render to accept live payments.",
    });
    return;
  }

  const { email, cycle } = req.body ?? {};
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) {
    res.status(400).json({ error: "Please provide a valid email address." });
    return;
  }
  const cleanCycle = cycle === "monthly" ? "monthly" : "yearly";
  const planCode =
    cleanCycle === "monthly"
      ? process.env.PAYSTACK_PLAN_MONTHLY?.trim()
      : process.env.PAYSTACK_PLAN_YEARLY?.trim();

  // Optional NGN fallback amount in kobo when using one-time plans (env configurable), otherwise require plan code
  const envAmount =
    cleanCycle === "monthly"
      ? Number(process.env.PAYSTACK_AMOUNT_MONTHLY_MINOR || 0)
      : Number(process.env.PAYSTACK_AMOUNT_YEARLY_MINOR || 0);

  if (!planCode && (!Number.isFinite(envAmount) || envAmount <= 0)) {
    res.status(503).json({
      error:
        cleanCycle === "monthly"
          ? "Configure PAYSTACK_PLAN_MONTHLY (or PAYSTACK_AMOUNT_MONTHLY_MINOR) on the server."
          : "Configure PAYSTACK_PLAN_YEARLY (or PAYSTACK_AMOUNT_YEARLY_MINOR) on the server.",
    });
    return;
  }

  const baseUrl = (process.env.APP_URL || "https://memora-k4ft.onrender.com").replace(/\/+$/, "");
  const payload: Record<string, unknown> = {
    email: cleanEmail,
    callback_url: `${baseUrl}/upgrade`,
    metadata: { app: "memora", tier: "pro", cycle: cleanCycle },
  };
  if (planCode) {
    payload.plan = planCode;
    payload.amount = Number.isFinite(envAmount) && envAmount > 0 ? Math.round(envAmount) : 10000;
  } else {
    payload.amount = Math.round(envAmount);
  }

  try {
    const paystackRes = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const data = (await paystackRes.json()) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string; reference?: string };
    };
    if (!paystackRes.ok || !data.status || !data.data?.authorization_url) {
      res.status(502).json({
        error: data.message || "Could not initialize Paystack checkout.",
      });
      return;
    }
    res.json({
      authorizationUrl: data.data.authorization_url,
      reference: data.data.reference,
    });
  } catch (err) {
    console.error("Paystack initialize error:", err);
    res.status(502).json({ error: "Could not reach Paystack right now. Please try again." });
  }
});

app.post("/api/paystack/verify", async (req, res) => {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) {
    res.status(503).json({ verified: false, error: "Paystack verification is not configured yet." });
    return;
  }

  const rawRef = typeof req.body?.reference === "string" ? req.body.reference.trim() : "";
  if (!rawRef || rawRef.length > 120 || !/^[a-zA-Z0-9._-]+$/.test(rawRef)) {
    res.status(400).json({ verified: false, error: "Invalid transaction reference." });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(rawRef)}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      }
    );
    const data = (await verifyRes.json()) as {
      status?: boolean;
      message?: string;
      data?: {
        status?: string;
        reference?: string;
        currency?: string;
        amount?: number;
        customer?: { email?: string };
        metadata?: { app?: string; tier?: string; cycle?: string };
      };
    };
    if (!verifyRes.ok || !data.status || data.data?.status !== "success") {
      res.status(402).json({
        verified: false,
        error: data.message || "Transaction has not been completed yet.",
      });
      return;
    }

    const paidEmail =
      typeof data.data.customer?.email === "string"
        ? data.data.customer.email.trim().toLowerCase()
        : "";
    const cycle = data.data.metadata?.cycle === "monthly" ? "monthly" : "yearly";
    const activated =
      Boolean(paidEmail) &&
      data.data.metadata?.app === "memora" &&
      Boolean(data.data.reference);

    if (activated && data.data.reference) {
      recordVerifiedProEntitlement(paidEmail, data.data.reference, cycle);
    }

    res.json({
      verified: true,
      activated,
      reference: data.data.reference,
      message: activated
        ? "Payment confirmed and Memora Pro is now activated for your account!"
        : "Payment confirmed by Paystack! Keep your reference code so we can link it to your account.",
    });
  } catch (err) {
    console.error("Paystack verify error:", err);
    res.status(502).json({ verified: false, error: "Could not verify transaction with Paystack." });
  }
});

async function startServer() {
  if (!IS_PROD) {
    // HMR is disabled in this environment; serve a WebSocket-free /@vite/client
    // stub that preserves full CSS injection (updateStyle/removeStyle) while
    // preventing Vite 8 from opening a dead wss://...:24678 connection.
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (!url.startsWith(".") && !url.startsWith("/"))) return url;
  const [pathAndQuery, hash] = url.split("#");
  const sep = pathAndQuery.includes("?") ? "&" : "?";
  return pathAndQuery + sep + queryToInject + (hash ? "#" + hash : "");
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer } = await import("vite");
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Memora server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
