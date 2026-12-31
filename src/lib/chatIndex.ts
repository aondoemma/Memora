import type { ChatMessage, ChatThread } from "../types";

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "have", "what",
  "show", "tell", "give", "find", "make", "look", "about", "into", "over", "some",
  "like", "just", "very", "more", "most", "when", "where", "which", "who", "how",
  "why", "can", "could", "would", "should", "will", "was", "were", "are", "been",
  "being", "also", "then", "than", "them", "they", "their", "there", "here", "does",
  "did", "done", "photo", "photos", "image", "images", "picture", "pictures",
  "memora", "please", "help", "want", "need", "know", "great", "good", "nice",
  "any", "all", "one", "two", "out", "get", "got", "let", "its", "our", "you",
  "has", "had", "not", "but", "too", "yet", "now", "say", "said", "use", "using",
  "only", "still", "back", "much", "such", "many", "even", "may", "might", "each",
]);

export function extractChatKeywords(messages: ChatMessage[], maxCount = 12): string[] {
  const counts = new Map<string, number>();
  for (const msg of messages) {
    const tokens = msg.content
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3 && t.length <= 28 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));

    const weight = msg.role === "user" ? 2 : 1;
    for (const token of tokens) {
      counts.set(token, (counts.get(token) ?? 0) + weight);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxCount)
    .map(([word]) => word);
}

export function deriveChatTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user" && m.content.trim().length > 0);
  if (!firstUser) return "New Conversation";
  const cleaned = firstUser.content.trim().replace(/\s+/g, " ");
  if (cleaned.length <= 54) return cleaned;
  const cut = cleaned.slice(0, 54);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 24 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function buildChatSummary(messages: ChatMessage[]): string {
  const last = [...messages].reverse().find((m) => m.content.trim().length > 0);
  if (!last) return "";
  const cleaned = last.content.trim().replace(/\s+/g, " ");
  return cleaned.length <= 160 ? cleaned : `${cleaned.slice(0, 157).trim()}…`;
}

export function buildIndexedThread(
  id: string,
  messages: ChatMessage[],
  createdAt?: number
): ChatThread {
  const now = Date.now();
  const lastTs = messages.length > 0 ? messages[messages.length - 1].timestamp : now;
  const firstTs = createdAt ?? (messages.length > 0 ? messages[0].timestamp : now);
  return {
    id,
    title: deriveChatTitle(messages),
    summary: buildChatSummary(messages),
    keywords: extractChatKeywords(messages, 12),
    messageCount: messages.length,
    lastMessageAt: lastTs,
    createdAt: firstTs,
    messages,
  };
}

export interface ChatSearchResult {
  thread: ChatThread;
  score: number;
  snippet?: string;
}

export function searchChatThreads(threads: ChatThread[], rawQuery: string): ChatSearchResult[] {
  const q = rawQuery.trim().toLowerCase();
  const sorted = [...threads].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
  if (!q) {
    return sorted.map((thread) => ({ thread, score: 0 }));
  }

  const tokens = q
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) {
    return sorted.map((thread) => ({ thread, score: 0 }));
  }

  const results: ChatSearchResult[] = [];
  for (const thread of sorted) {
    const titleLower = thread.title.toLowerCase();
    const summaryLower = thread.summary.toLowerCase();
    const kwLower = thread.keywords.map((k) => k.toLowerCase());

    let score = 0;
    let snippet: string | undefined;

    if (titleLower.includes(q)) score += 10;
    if (summaryLower.includes(q)) score += 6;

    for (const token of tokens) {
      if (titleLower.includes(token)) score += 5;
      if (kwLower.some((k) => k.includes(token))) score += 4;
      if (summaryLower.includes(token)) score += 3;

      for (const msg of thread.messages) {
        const lower = msg.content.toLowerCase();
        const idx = lower.indexOf(token);
        if (idx !== -1) {
          score += msg.role === "user" ? 2.5 : 1.5;
          if (!snippet) {
            const start = Math.max(0, idx - 32);
            const end = Math.min(msg.content.length, idx + 72);
            const raw = msg.content.slice(start, end).replace(/\s+/g, " ").trim();
            snippet = `${start > 0 ? "…" : ""}${raw}${end < msg.content.length ? "…" : ""}`;
          }
          break;
        }
      }
    }

    if (score > 0) {
      results.push({ thread, score, snippet });
    }
  }

  return results.sort((a, b) => b.score - a.score || b.thread.lastMessageAt - a.thread.lastMessageAt);
}

export function selectRelevantPastChats(
  threads: ChatThread[],
  excludeId: string,
  query: string,
  maxThreads = 5
): Array<{ title: string; date: string; summary: string; keywords: string[] }> {
  const candidates = threads.filter((t) => t.id !== excludeId && t.messageCount > 0);
  if (candidates.length === 0) return [];

  const matched = searchChatThreads(candidates, query);
  const ranked =
    query.trim().length > 0 && matched.some((r) => r.score > 0)
      ? matched.filter((r) => r.score > 0).map((r) => r.thread)
      : [...candidates].sort((a, b) => b.lastMessageAt - a.lastMessageAt);

  return ranked.slice(0, maxThreads).map((t) => ({
    title: t.title.slice(0, 60),
    date: new Date(t.lastMessageAt).toISOString().slice(0, 10),
    summary: t.summary.slice(0, 160),
    keywords: t.keywords.slice(0, 8),
  }));
}
