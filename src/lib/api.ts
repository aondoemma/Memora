import type {
  PhotoRecord,
  SceneAnalysisResult,
  SceneSearchMatch,
  SceneSearchResponse,
} from "../types";

export async function analyzePhotoScene(
  imageBase64: string,
  mimeType: string
): Promise<SceneAnalysisResult> {
  const response = await fetch("/api/analyze-photo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageBase64, mimeType }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Scene analysis failed (${response.status}).`);
  }
  return payload as SceneAnalysisResult;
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

  const response = await fetch("/api/generate-smart-albums", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photos: compact, existingAlbumNames }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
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
}): Promise<{
  reply: string;
  matchedPhotoIds: string[];
  sources: import("../types").CitationSource[];
  webSearchNote?: string;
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

  const response = await fetch("/api/assistant-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: params.message,
      history: params.history.slice(-8),
      photos: compact,
      pastChats: params.pastChats ?? [],
      useWebSearch: params.useWebSearch,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Assistant request failed (${response.status}).`);
  }
  return {
    reply: String(payload?.reply ?? ""),
    matchedPhotoIds: Array.isArray(payload?.matchedPhotoIds) ? payload.matchedPhotoIds : [],
    sources: Array.isArray(payload?.sources) ? payload.sources : [],
    ...(typeof payload?.webSearchNote === "string" ? { webSearchNote: payload.webSearchNote } : {}),
  };
}
