import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  ExternalLink,
  Globe,
  History,
  Loader2,
  Lock,
  MessageSquarePlus,
  Mic,
  MicOff,
  Search,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { usePlan } from "../contexts/PlanContext";
import { useSettings } from "../contexts/SettingsContext";
import {
  PlanApiError,
  sendAssistantMessage,
  type AssistantStatusEvent,
} from "../lib/api";
import { notifyAiReplyReady } from "../lib/notifications";
import {
  buildIndexedThread,
  searchChatThreads,
  selectRelevantPastChats,
} from "../lib/chatIndex";
import {
  deleteCloudChatThread,
  fetchCloudChatMessages,
  fetchCloudChats,
  saveCloudChatMessage,
  upsertCloudChatThread,
} from "../lib/cloudSync";
import { deleteChatThread, loadChatThreads, saveChatThread } from "../lib/storage";
import type { ChatMessage, ChatThread, PhotoRecord } from "../types";
import { BrandLogo } from "./BrandLogo";

interface AskViewProps {
  photos: PhotoRecord[];
  onOpenPhoto: (photo: PhotoRecord) => void;
  userId?: string;
  isVerifiedUser?: boolean;
}

const STARTER_QUESTIONS = [
  "Show me calm photos that would make a great phone wallpaper",
  "Which of my photos have warm golden hour lighting?",
  "Group my favorite memories and tell me what they have in common",
  "What photos did I save recently?",
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function makeChatId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatThreadTime(ms: number): string {
  const diff = Date.now() - ms;
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function AskView({ photos, onOpenPhoto, userId, isVerifiedUser }: AskViewProps) {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>(() => makeChatId("chat"));
  const [activeCreatedAt, setActiveCreatedAt] = useState<number>(() => Date.now());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendingStatus, setSendingStatus] = useState<AssistantStatusEvent>({
    phase: "memories",
    text: "Looking through your memories...",
  });
  // Default off so photo & memory chat replies in ~1s without stalling on search quota
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const threadsRef = useRef<ChatThread[]>([]);
  threadsRef.current = threads;

  const {
    isPro,
    limits,
    usage,
    canAsk,
    recordAskMessage,
    syncUsageFromServer,
    refreshPlanStatus,
    openProModal,
  } = usePlan();
  const { settings } = useSettings();
  const canCloudSync = Boolean(isPro && userId && isVerifiedUser);
  const remainingAsk = isPro ? Infinity : Math.max(0, limits.askMessagesPerDay - usage.askMessages);
  const effectiveWebSearch = isPro ? useWebSearch : false;

  const photoMap = useMemo(() => {
    const map = new Map<string, PhotoRecord>();
    for (const p of photos) map.set(p.id, p);
    return map;
  }, [photos]);

  const filteredHistory = useMemo(
    () => searchChatThreads(threads, historyQuery),
    [threads, historyQuery]
  );

  // Load saved & indexed chat threads from IndexedDB, then merge cloud metadata
  useEffect(() => {
    let cancelled = false;
    const loadAll = async () => {
      setHistoryLoading(true);
      const localThreads = await loadChatThreads();
      if (cancelled) return;
      setThreads(localThreads);
      setHistoryLoading(false);

      if (!canCloudSync || !userId) return;
      try {
        const cloudThreads = await fetchCloudChats(userId);
        if (cancelled || cloudThreads.length === 0) return;

        const mergedMap = new Map<string, ChatThread>();
        for (const t of localThreads) mergedMap.set(t.id, t);
        for (const ct of cloudThreads) {
          const existing = mergedMap.get(ct.id);
          if (!existing) {
            mergedMap.set(ct.id, ct);
          } else if (ct.lastMessageAt > existing.lastMessageAt && existing.messages.length === 0) {
            mergedMap.set(ct.id, ct);
          }
        }
        const merged = Array.from(mergedMap.values()).sort(
          (a, b) => b.lastMessageAt - a.lastMessageAt
        );
        setThreads(merged);
      } catch (err) {
        console.warn("Cloud chat history load skipped:", err);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [canCloudSync, userId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const persistThreadUpdate = useCallback(
    async (
      threadId: string,
      createdAt: number,
      nextMessages: ChatMessage[],
      newMsgToSync: ChatMessage
    ) => {
      const indexed = buildIndexedThread(threadId, nextMessages, createdAt);
      setThreads((prev) => {
        const others = prev.filter((t) => t.id !== indexed.id);
        return [indexed, ...others].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
      });
      await saveChatThread(indexed);

      if (canCloudSync && userId) {
        try {
          await upsertCloudChatThread(userId, indexed);
          await saveCloudChatMessage(userId, indexed.id, newMsgToSync);
        } catch (err) {
          console.warn("Cloud chat sync failed:", err);
        }
      }
    },
    [canCloudSync, userId]
  );

  const speakText = (text: string) => {
    if (!speakReplies || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    window.speechSynthesis.speak(utterance);
  };

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;
    if (!canAsk) {
      openProModal("ask-limit");
      return;
    }
    recordAskMessage();

    const threadId = activeThreadId;
    const createdAt = messages.length === 0 ? Date.now() : activeCreatedAt;
    if (messages.length === 0) {
      setActiveCreatedAt(createdAt);
    }

    const userMsg: ChatMessage = {
      id: makeChatId("u"),
      role: "user",
      content: text,
      timestamp: Date.now(),
    };

    const historySnapshot = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    const pastChatsContext = selectRelevantPastChats(threadsRef.current, threadId, text, 5);
    const messagesWithUser = [...messages, userMsg];

    setMessages(messagesWithUser);
    setInput("");
    setChatError(null);
    setVoiceError(null);
    setShowHistory(false);
    setSendingStatus({
      phase: "memories",
      text: "Looking through your memories...",
    });
    setSending(true);

    // Save user message immediately so it's never lost even if offline
    void persistThreadUpdate(threadId, createdAt, messagesWithUser, userMsg);

    try {
      const response = await sendAssistantMessage({
        message: text,
        history: historySnapshot,
        photos,
        pastChats: pastChatsContext,
        useWebSearch: effectiveWebSearch,
        onStatus: (evt) => setSendingStatus(evt),
      });
      if (response.usage) {
        syncUsageFromServer(response.usage);
      }

      const assistantMsg: ChatMessage = {
        id: makeChatId("a"),
        role: "assistant",
        content: response.reply,
        matchedPhotoIds: response.matchedPhotoIds,
        sources: response.sources,
        timestamp: Date.now(),
        ...(response.webSearchNote ? { note: response.webSearchNote } : {}),
      };
      const messagesWithReply = [...messagesWithUser, assistantMsg];
      setMessages(messagesWithReply);
      void persistThreadUpdate(threadId, createdAt, messagesWithReply, assistantMsg);
      notifyAiReplyReady(response.reply, settings);
      speakText(response.reply);
    } catch (err) {
      if (err instanceof PlanApiError) {
        if (err.usage) syncUsageFromServer(err.usage);
        void refreshPlanStatus();
        openProModal(err.code === "PLAN_PRO_REQUIRED" ? "web-search" : "ask-limit");
      }
      setChatError(err instanceof Error ? err.message : "Could not reach Memora assistant.");
    } finally {
      setSending(false);
    }
  };

  const handleOpenThread = async (thread: ChatThread) => {
    setChatError(null);
    setVoiceError(null);
    setActiveThreadId(thread.id);
    setActiveCreatedAt(thread.createdAt);
    setShowHistory(false);

    if (thread.messages.length > 0) {
      setMessages(thread.messages);
      return;
    }

    setMessages([]);
    if (canCloudSync && userId) {
      try {
        const cloudMsgs = await fetchCloudChatMessages(userId, thread.id);
        setMessages(cloudMsgs);
        const hydrated = buildIndexedThread(thread.id, cloudMsgs, thread.createdAt);
        setThreads((prev) =>
          prev.map((t) => (t.id === thread.id ? hydrated : t))
        );
        void saveChatThread(hydrated);
      } catch (err) {
        console.warn("Could not load cloud messages:", err);
        setChatError("Could not load saved messages for this chat.");
      }
    }
  };

  const handleDeleteThread = async (id: string) => {
    setThreads((prev) => prev.filter((t) => t.id !== id));
    await deleteChatThread(id);
    if (activeThreadId === id) {
      startNewChat();
    }
    if (canCloudSync && userId) {
      try {
        await deleteCloudChatThread(userId, id);
      } catch (err) {
        console.warn("Could not delete cloud chat:", err);
      }
    }
  };

  const startNewChat = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setActiveThreadId(makeChatId("chat"));
    setActiveCreatedAt(Date.now());
    setMessages([]);
    setChatError(null);
    setVoiceError(null);
    setShowHistory(false);
  };

  const toggleVoice = () => {
    setVoiceError(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError("Voice input isn't supported in this browser. Try Chrome on Android or desktop.");
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput(transcript);
          void handleSend(transcript);
        }
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceError("Could not hear audio. Please check microphone permissions.");
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setVoiceError("Unable to start voice recognition.");
    }
  };

  return (
    <section className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4 min-h-[calc(100dvh-180px)] md:min-h-[calc(100dvh-148px)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-zinc-200/90 pb-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
            Ask Memora
          </h1>
          <p className="mt-1 text-sm text-zinc-500 leading-snug">
            Chat or speak with your memories — conversations save and index automatically.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:shrink-0">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className={`min-h-[38px] min-w-0 inline-flex items-center justify-center gap-1 rounded-xl border px-2 sm:px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showHistory
                ? "border-blue-600 bg-blue-50 text-blue-700"
                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              History{threads.length > 0 ? ` (${threads.length})` : ""}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPro) {
                openProModal("web-search");
                return;
              }
              setUseWebSearch((v) => !v);
            }}
            className={`min-h-[38px] min-w-0 inline-flex items-center justify-center gap-1 rounded-xl border px-2 sm:px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              effectiveWebSearch
                ? "border-blue-600 bg-blue-50 text-blue-700"
                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            {isPro ? (
              <Globe className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            )}
            <span className="truncate">Web</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (speakReplies && typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
              }
              setSpeakReplies((v) => !v);
            }}
            aria-label={speakReplies ? "Mute spoken replies" : "Read replies aloud"}
            className={`min-h-[38px] min-w-0 inline-flex items-center justify-center gap-1 rounded-xl border px-2 sm:px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              speakReplies
                ? "border-zinc-900 bg-zinc-900 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            {speakReplies ? (
              <Volume2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">Voice</span>
          </button>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={startNewChat}
            aria-label="Start new conversation"
            className="min-h-[38px] w-full sm:w-auto sm:min-w-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 hover:bg-zinc-50 cursor-pointer shrink-0"
          >
            <MessageSquarePlus className="h-4 w-4 shrink-0" />
            <span className="sm:hidden">New chat</span>
          </button>
        )}
      </div>

      {showHistory && (
        <div className="mt-4 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-900">Saved Chat Index</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={startNewChat}
                className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                New
              </button>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                aria-label="Close history"
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Search past chats, topics, or keywords..."
              aria-label="Search saved chats"
              className="w-full min-h-[40px] rounded-xl border border-zinc-200 bg-[#F7F7F8] pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {historyLoading ? (
            <p className="py-4 text-center text-xs text-zinc-500">Loading saved chats...</p>
          ) : filteredHistory.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-500">
              {threads.length === 0
                ? "No saved chats yet. Your conversations will appear here automatically."
                : "No saved chats match your search."}
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100">
              {filteredHistory.map(({ thread, snippet }) => {
                const isActive = thread.id === activeThreadId;
                return (
                  <div
                    key={thread.id}
                    className={`flex items-start justify-between gap-2 py-2.5 px-2 rounded-xl transition-colors ${
                      isActive ? "bg-blue-50/70" : "hover:bg-zinc-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenThread(thread)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium text-zinc-900">
                          {thread.title}
                        </p>
                        <span className="shrink-0 text-[11px] text-zinc-400 tabular-nums">
                          {formatThreadTime(thread.lastMessageAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-zinc-500">
                        {snippet || thread.summary || `${thread.messageCount} messages`}
                      </p>
                      {thread.keywords.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {thread.keywords.slice(0, 4).map((kw) => (
                            <span
                              key={kw}
                              className="rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-500"
                            >
                              {kw}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteThread(thread.id)}
                      aria-label={`Delete conversation ${thread.title}`}
                      className="mt-0.5 min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-red-50 hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="flex-1 min-w-0 space-y-5">
        {messages.length === 0 ? (
          <div className="py-3 space-y-5">
            <div className="flex flex-col items-center text-center space-y-2.5 px-2">
              <BrandLogo size={48} />
              <div className="max-w-md">
                <h2 className="text-lg font-semibold tracking-tight text-zinc-900">
                  Your memories, conversational
                </h2>
                <p className="mt-1 text-sm text-zinc-500 leading-relaxed">
                  Ask about any photo or tap the mic to speak. Every chat is saved and indexed so Memora can recall past answers anytime.
                </p>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleSend(q)}
                  className="w-full min-w-0 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50 transition-colors cursor-pointer leading-snug"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const matchedPhotos = (msg.matchedPhotoIds ?? [])
              .map((id) => photoMap.get(id))
              .filter((p): p is PhotoRecord => Boolean(p));

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === "user"
                      ? "bg-blue-600 text-white"
                      : "bg-white border border-zinc-200 text-zinc-800"
                  }`}
                >
                  {msg.content}
                </div>

                {msg.note && (
                  <p className="mt-1.5 text-[11px] text-zinc-500">{msg.note}</p>
                )}

                {matchedPhotos.length > 0 && (
                  <div className="mt-2.5 grid w-full max-w-xl grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {matchedPhotos.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenPhoto(p)}
                        className="group overflow-hidden rounded-xl border border-zinc-200 bg-white text-left cursor-pointer"
                      >
                        <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-200">
                          <img
                            src={p.thumbSrc || p.src}
                            alt={p.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                          />
                        </div>
                        <p className="truncate px-2.5 py-1.5 text-xs font-medium text-zinc-900">
                          {p.title}
                        </p>
                      </button>
                    ))}
                  </div>
                )}

                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                    <span className="font-medium text-zinc-600">Sources:</span>
                    {msg.sources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline max-w-[200px]"
                      >
                        <span className="truncate">{src.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        {sending && (
          <div
            key={sendingStatus.phase}
            className="flex items-center gap-2 text-xs text-zinc-500 transition-opacity"
          >
            {sendingStatus.phase === "web" ? (
              <Globe className="h-4 w-4 animate-spin text-blue-600 shrink-0" />
            ) : (
              <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0" />
            )}
            <span className={sendingStatus.phase === "web" ? "font-medium text-blue-600" : ""}>
              {sendingStatus.text}
            </span>
          </div>
        )}

        {chatError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {chatError}
          </div>
        )}

        {voiceError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            {voiceError}
          </div>
        )}

        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="mt-auto w-full min-w-0 pt-2 pb-1 space-y-2"
      >
        {!isPro && !canAsk && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
            <span>You&apos;ve reached today&apos;s {limits.askMessagesPerDay} free Ask messages.</span>
            <button
              type="button"
              onClick={() => openProModal("ask-limit")}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 font-medium text-white hover:bg-blue-700 cursor-pointer shrink-0"
            >
              <Sparkles className="h-3 w-3" />
              Upgrade
            </button>
          </div>
        )}
        <div className="flex w-full min-w-0 items-center gap-1.5 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-sm focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15">
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? "Stop voice input" : "Speak a question"}
            className={`h-11 w-11 inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
              listening
                ? "bg-red-600 text-white"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            }`}
          >
            {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              !canAsk
                ? "Daily free limit reached — upgrade for unlimited"
                : listening
                  ? "Listening..."
                  : "Ask about your photos..."
            }
            aria-label="Message Memora assistant"
            className="min-w-0 flex-1 h-11 bg-transparent px-1 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
          />

          <button
            type="submit"
            disabled={!input.trim() || sending || !canAsk}
            aria-label="Send message"
            className="h-11 w-11 inline-flex items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
        </div>
        {!isPro && (
          <div className="flex items-center justify-between px-1 text-[11px] text-zinc-500">
            <span className="tabular-nums">
              {remainingAsk} of {limits.askMessagesPerDay} free messages left today · Local history
            </span>
            <button
              type="button"
              onClick={() => openProModal("chat-sync")}
              className="font-medium text-blue-600 hover:underline cursor-pointer"
            >
              Sync with Pro
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
