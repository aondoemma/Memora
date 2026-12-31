export type TimeOfDay =
  | "morning"
  | "midday"
  | "golden hour"
  | "evening"
  | "night"
  | "indoor";

export type SettingType = "outdoor" | "indoor";

export type SceneCategory =
  | "Coast & Beach"
  | "Mountains & Nature"
  | "Food & Dining"
  | "City & Streets"
  | "Indoors & Home"
  | "Portraits & People"
  | "Pets & Animals"
  | "Night & Lights"
  | "Architecture"
  | "Travel & Transit"
  | "Everyday";

export const ALL_SCENE_CATEGORIES: SceneCategory[] = [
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

export interface VideoEditSettings {
  trimStart: number;
  trimEnd: number;
  playbackRate: number;
  muted: boolean;
  rotation: 0 | 90 | 180 | 270;
  flipH: boolean;
  filter: "original" | "vivid" | "warm" | "cool" | "bw" | "vintage" | "cinema";
  brightness: number;
  contrast: number;
  saturation: number;
  captionText: string;
  captionColor: string;
  captionPosition: "top" | "center" | "bottom";
  captionSize: number;
}

export interface PhotoRecord {
  id: string;
  title: string;
  src: string;
  thumbSrc: string;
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
  isSample?: boolean;
  analyzed: boolean;
  analysisError?: string;
  mediaType?: "photo" | "video";
  duration?: number;
  videoBlobId?: string;
  nativeVideoUrl?: string;
  videoEdits?: VideoEditSettings;
}

export interface AlbumRecord {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  coverPhotoId?: string;
}

export interface SceneAnalysisResult {
  title: string;
  sceneCategory: SceneCategory;
  sceneDescription: string;
  tags: string[];
  mood: string;
  timeOfDay: TimeOfDay;
  setting: SettingType;
  dominantColor: string;
}

export interface SceneSearchMatch {
  id: string;
  reason: string;
  relevance: number;
}

export interface SceneSearchResponse {
  matches: SceneSearchMatch[];
  suggestions: string[];
}

export type AppTab = "photos" | "scenes" | "search" | "ask" | "albums";

export interface SmartAlbumSuggestion {
  name: string;
  description: string;
  theme: string;
  photoIds: string[];
}

export interface CitationSource {
  url: string;
  title: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  matchedPhotoIds?: string[];
  sources?: CitationSource[];
  timestamp: number;
  note?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  summary: string;
  keywords: string[];
  messageCount: number;
  lastMessageAt: number;
  createdAt: number;
  messages: ChatMessage[];
}
