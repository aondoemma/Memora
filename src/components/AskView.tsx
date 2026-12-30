import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  ExternalLink,
  Globe,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { sendAssistantMessage } from "../lib/api";
import type { ChatMessage, PhotoRecord } from "../types";
import { BrandLogo } from "./BrandLogo";

interface AskViewProps {
  photos: PhotoRecord[];
  onOpenPhoto: (photo: PhotoRecord) => void;
}

const STARTER_QUESTIONS = [
  "Show me calm photos that would make a great phone wallpaper",
  "How can I make the croissant and coffee in my breakfast photo at home?",
  "Give me travel tips inspired by my rainy night street and mountain photos",
  "Which of my photos have warm golden hour lighting?",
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

export function AskView({ photos, onOpenPhoto }: AskViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const photoMap = useMemo(() => {
    const map = new Map<string, PhotoRecord>();
    for (const p of photos) map.set(p.id, p);
    return map;
  }, [photos]);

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

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
      timestamp: Date.now(),
    };

    const historySnapshot = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setChatError(null);
    setVoiceError(null);
    setSending(true);

    try {
      const response = await sendAssistantMessage({
        message: text,
        history: historySnapshot,
        photos,
        useWebSearch,
      });

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: response.reply,
        matchedPhotoIds: response.matchedPhotoIds,
        sources: response.sources,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      speakText(response.reply);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Could not reach Memora assistant.");
    } finally {
      setSending(false);
    }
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

  const resetChat = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setMessages([]);
    setChatError(null);
    setVoiceError(null);
  };

  return (
    <section className="mx-auto flex max-w-3xl flex-col min-h-[calc(100vh-170px)] md:min-h-[calc(100vh-140px)] pb-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-zinc-200/90 pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
            Ask Memora
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Chat or speak to find memories, compare scenes, and look up real-world details.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setUseWebSearch((v) => !v)}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              useWebSearch
                ? "border-blue-600 bg-blue-50 text-blue-700"
                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Web Search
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
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              speakReplies
                ? "border-zinc-900 bg-zinc-900 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            {speakReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            Voice Out
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={resetChat}
              aria-label="Start new conversation"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-5 space-y-5">
        {messages.length === 0 ? (
          <div className="py-6 space-y-6">
            <div className="flex flex-col items-center text-center space-y-3">
              <BrandLogo size={48} />
              <div className="max-w-md">
                <h2 className="text-lg font-semibold tracking-tight text-zinc-900">
                  Your memories, conversational
                </h2>
                <p className="mt-1 text-sm text-zinc-500 leading-relaxed">
                  Ask about any photo in your library or tap the microphone to talk hands-free. Turn on Web Search for live travel tips, recipes, and context.
                </p>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleSend(q)}
                  className="rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 text-left text-sm text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50 transition-colors cursor-pointer leading-snug"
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
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>
              {useWebSearch ? "Searching memories & web..." : "Looking through your photos..."}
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
        className="sticky bottom-16 md:bottom-0 pt-2 bg-[#F7F7F8]"
      >
        <div className="flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-sm focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15">
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? "Stop voice input" : "Speak a question"}
            className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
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
              listening
                ? "Listening... speak now"
                : "Ask about your photos, or ask the web..."
            }
            aria-label="Message Memora assistant"
            className="min-h-[44px] flex-1 bg-transparent px-1 text-[15px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
          />

          <button
            type="submit"
            disabled={!input.trim() || sending}
            aria-label="Send message"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
        </div>
      </form>
    </section>
  );
}
