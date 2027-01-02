import { auth } from "./firebase";
import type { DailyUsage, PlanTier } from "./plan";
import type {
  PhotoRecord,
  SceneAnalysisResult,
  SceneSearchMatch,
  SceneSearchResponse,
} from "../types";

export class PlanApiError extends Error {
  status: number;
  code: string;
  usage?: DailyUsage;

  constructor(message: string, status: number, code: string, usage?: DailyUsage) {
    super(message);
    this.name = "PlanApiError";
    this.status = status;
    this.code = code;
    this.usage = usage;
  }
}

export type AssistantStatusPhase = "memories" | "web" | "fallback";

export interface AssistantStatusEvent {
  phase: AssistantStatusPhase;
  text: string;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Proceed unauthenticated; server treats caller as Free guest
  }
  return headers;
}

export async function fetchServerPlanStatus(): Promise<{
  plan: PlanTier;
  isPro: boolean;
  usage: DailyUsage;
}> {
  const headers = await getAuthHeaders();
  const response = await fetch("/api/plan/status", {
    method: "GET",
    headers,
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Could not check plan status (${response.status}).`);
  }
  return {
    plan: payload?.plan === "pro" ? "pro" : "free",
    isPro: payload?.isPro === true,
    usage: {
      date: String(payload?.usage?.date ?? ""),
      aiTags: Number(payload?.usage?.aiTags ?? 0),
      askMessages: Number(payload?.usage?.askMessages ?? 0),
    },
  };
}

export async function uploadCloudMedia(
  photoId: string,
  dataUrl: string,
  requestedQuality: "compact" | "standard"
): Promise<{ url: string; quality: "compact" | "standard" } | null> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/media/upload", {
      method: "POST",
      headers,
      body: JSON.stringify({ photoId, dataUrl, requestedQuality }),
    });
    if (response.status === 503 || response.status === 401 || response.status === 400) {
      return null;
    }
    if (!response.ok) return null;
    const payload = await response.json().catch(() => ({}));
    if (typeof payload?.url === "string" && payload.url.startsWith("https://")) {
      return {
        url: payload.url,
        quality: payload?.quality === "standard" ? "standard" : "compact",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function deleteCloudMedia(ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    const headers = await getAuthHeaders();
    await fetch("/api/media/delete", {
      method: "POST",
      headers,
      body: JSON.stringify({ ids: ids.slice(0, 50) }),
    });
  } catch {
    // Best-effort cloud asset cleanup
  }
}

export async function analyzePhotoScene(
  imageBase64: string,
  mimeType: string
): Promise<SceneAnalysisResult & { usage?: DailyUsage }> {
  const headers = await getAuthHeaders();
  const response = await fetch("/api/analyze-photo", {
    method: "POST",
    headers,
    body: JSON.stringify({ imageBase64, mimeType }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (typeof payload?.code === "string" && payload.code.startsWith("PLAN_")) {
      throw new PlanApiError(
        payload?.error || "Plan limit reached.",
        response.status,
        payload.code,
        payload?.usage
      );
    }
    throw new Error(payload?.error || `Scene analysis failed (${response.status}).`);
  }
  return payload as SceneAnalysisResult & { usage?: DailyUsage };
}

export async function searchScenesSemantic(
  query: string,
  photos: PhotoRecord[]
): Promise<SceneSearchResponse> {
  const compact = photos.map((p) => ({
    id: p.id,
    title: p.title,
    sceneCategory: p.sceneCategory,
    sceneDescription: p.sceneDescription,
    tags: p.tags,
    mood: p.mood,
    timeOfDay: p.timeOfDay,
    setting: p.setting,
  }));

  const response = await fetch("/api/search-scenes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, photos: compact }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Scene search failed (${response.status}).`);
  }
  return payload as SceneSearchResponse;
}

export function localSceneMatch(query: string, photos: PhotoRecord[]): SceneSearchMatch[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const tokens = normalized
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return [];

  const results: SceneSearchMatch[] = [];
  for (const photo of photos) {
    const title = photo.title.toLowerCase();
    const category = photo.sceneCategory.toLowerCase();
    const desc = photo.sceneDescription.toLowerCase();
    const tags = photo.tags.map((t) => t.toLowerCase());
    const mood = photo.mood.toLowerCase();
    const time = photo.timeOfDay.toLowerCase();
    const setting = photo.setting.toLowerCase();

    let score = 0;
    const hitTerms: string[] = [];

    for (const token of tokens) {
      let matched = false;
      if (title.includes(token)) {
        score += 4;
        matched = true;
      }
      if (tags.some((t) => t.includes(token))) {
        score += 3.5;
        matched = true;
      }
      if (category.includes(token)) {
        score += 3;
        matched = true;
      }
      if (mood.includes(token) || time.includes(token) || setting.includes(token)) {
        score += 2.5;
        matched = true;
      }
      if (desc.includes(token)) {
        score += 2;
        matched = true;
      }
      if (matched) hitTerms.push(token);
    }

    if (score > 0) {
      const uniqueHits = Array.from(new Set(hitTerms)).slice(0, 3);
      results.push({
        id: photo.id,
        reason: `Matches ${uniqueHits.join(", ")}`,
        relevance: Math.min(1, score / (tokens.length * 4)),
      });
    }
  }

  return results.sort((a, b) => b.relevance - a.relevance);
}

export async function generateSmartAlbums(
  photos: PhotoRecord[],
  existingAlbumNames: string[]
): Promise<import("../types").SmartAlbumSuggestion[]> {
  const compact = photos.map((p) => ({
    id: p.id,
    title: p.title,
    sceneCategory: p.sceneCategory,
    sceneDescription: p.sceneDescription,
    tags: p.tags,
    mood: p.mood,
    timeOfDay: p.timeOfDay,
    setting: p.setting,
    dateTaken: p.dateTaken,
  }));

  const headers = await getAuthHeaders();
  const response = await fetch("/api/generate-smart-albums", {
    method: "POST",
    headers,
    body: JSON.stringify({ photos: compact, existingAlbumNames }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (typeof payload?.code === "string" && payload.code.startsWith("PLAN_")) {
      throw new PlanApiError(
        payload?.error || "Memora Pro required.",
        response.status,
        payload.code
      );
    }
    throw new Error(payload?.error || `Smart album generation failed (${response.status}).`);
  }
  return Array.isArray(payload?.suggestions) ? payload.suggestions : [];
}

export async function sendAssistantMessage(params: {
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  photos: PhotoRecord[];
  pastChats?: Array<{ title: string; date: string; summary: string; keywords: string[] }>;
  useWebSearch: boolean;
  onStatus?: (event: AssistantStatusEvent) => void;
}): Promise<{
  reply: string;
  matchedPhotoIds: string[];
  sources: import("../types").CitationSource[];
  webSearchNote?: string;
  usage?: DailyUsage;
}> {
  const compact = params.photos.slice(0, 140).map((p) => ({
    id: p.id,
    title: p.title,
    sceneCategory: p.sceneCategory,
    sceneDescription: p.sceneDescription,
    tags: p.tags,
    mood: p.mood,
    timeOfDay: p.timeOfDay,
    setting: p.setting,
    dateTaken: p.dateTaken,
    favorite: p.favorite,
  }));

  const headers = await getAuthHeaders();
  const wantStream = Boolean(params.onStatus);
  const response = await fetch("/api/assistant-chat", {
    method: "POST",
    headers,
    body: JSON.stringify({
      message: params.message,
      history: params.history.slice(-8),
      photos: compact,
      pastChats: params.pastChats ?? [],
      useWebSearch: params.useWebSearch,
      stream: wantStream,
    }),
  });

  const contentType = response.headers.get("content-type") ?? "";

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    if (typeof payload?.code === "string" && payload.code.startsWith("PLAN_")) {
      throw new PlanApiError(
        payload?.error || "Plan limit reached.",
        response.status,
        payload.code,
        payload?.usage
      );
    }
    throw new Error(payload?.error || `Assistant request failed (${response.status}).`);
  }

  if (wantStream && contentType.includes("application/x-ndjson") && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finalResult: {
      reply: string;
      matchedPhotoIds: string[];
      sources: import("../types").CitationSource[];
      webSearchNote?: string;
      usage?: DailyUsage;
    } | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        let evt: Record<string, unknown>;
        try {
          evt = JSON.parse(line) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (evt.type === "status" && typeof evt.text === "string") {
          const phase: AssistantStatusPhase =
            evt.phase === "web" || evt.phase === "fallback" ? evt.phase : "memories";
          params.onStatus?.({ phase, text: evt.text });
        } else if (evt.type === "result") {
          finalResult = {
            reply: String(evt.reply ?? ""),
            matchedPhotoIds: Array.isArray(evt.matchedPhotoIds)
              ? (evt.matchedPhotoIds as string[])
              : [],
            sources: Array.isArray(evt.sources)
              ? (evt.sources as import("../types").CitationSource[])
              : [],
            ...(typeof evt.webSearchNote === "string"
              ? { webSearchNote: evt.webSearchNote }
              : {}),
            ...(evt.usage ? { usage: evt.usage as DailyUsage } : {}),
          };
        } else if (evt.type === "error") {
          throw new Error(String(evt.error || "Assistant request failed."));
        }
      }
    }

    if (finalResult) {
      return finalResult;
    }
    throw new Error("Connection closed before Memora finished replying.");
  }

  const payload = await response.json().catch(() => ({}));
  return {
    reply: String(payload?.reply ?? ""),
    matchedPhotoIds: Array.isArray(payload?.matchedPhotoIds) ? payload.matchedPhotoIds : [],
    sources: Array.isArray(payload?.sources) ? payload.sources : [],
    ...(typeof payload?.webSearchNote === "string" ? { webSearchNote: payload.webSearchNote } : {}),
    ...(payload?.usage ? { usage: payload.usage as DailyUsage } : {}),
  };
}
