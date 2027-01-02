import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Clock,
  FolderPlus,
  Loader2,
  Mic,
  MicOff,
  Search,
  X,
} from "lucide-react";
import { SUGGESTED_SCENE_PROMPTS } from "../data/sampleLibrary";
import { localSceneMatch, searchScenesSemantic } from "../lib/api";
import {
  clearRecentSearches,
  loadRecentSearches,
  saveRecentSearch,
} from "../lib/storage";
import type { PhotoRecord, SceneSearchMatch, SettingType, TimeOfDay } from "../types";
import { PhotoTile } from "./PhotoTile";

interface SearchViewProps {
  photos: PhotoRecord[];
  initialQuery?: string;
  onConsumeInitialQuery?: () => void;
  onOpenPhoto: (photo: PhotoRecord) => void;
  onToggleFavorite: (id: string) => void;
  onSaveResultsAsAlbum: (name: string, photoIds: string[]) => void;
  onLongPressPhoto?: (photo: PhotoRecord) => void;
}

const TIME_OPTIONS: Array<{ value: TimeOfDay | "all"; label: string }> = [
  { value: "all", label: "Any time" },
  { value: "morning", label: "Morning" },
  { value: "golden hour", label: "Golden hour" },
  { value: "night", label: "Night" },
  { value: "indoor", label: "Indoor light" },
];

export function SearchView({
  photos,
  initialQuery,
  onConsumeInitialQuery,
  onOpenPhoto,
  onToggleFavorite,
  onSaveResultsAsAlbum,
  onLongPressPhoto,
}: SearchViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [settingFilter, setSettingFilter] = useState<SettingType | "all">("all");
  const [timeFilter, setTimeFilter] = useState<TimeOfDay | "all">("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [isSearching, setIsSearching] = useState(false);
  const [semanticMatches, setSemanticMatches] = useState<SceneSearchMatch[] | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());
  const [savedAlbumMsg, setSavedAlbumMsg] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const toggleVoiceSearch = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setSearchError("Voice search isn't supported in this browser.");
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          void runSemanticSearch(transcript);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const photoMap = useMemo(() => {
    const map = new Map<string, PhotoRecord>();
    for (const p of photos) map.set(p.id, p);
    return map;
  }, [photos]);

  const runSemanticSearch = async (rawQuery: string) => {
    const cleaned = rawQuery.trim();
    if (!cleaned) {
      setSemanticMatches(null);
      setSuggestions([]);
      setSearchError(null);
      return;
    }

    setQuery(cleaned);
    setSavedAlbumMsg(null);
    setRecentSearches(saveRecentSearch(cleaned));
    setIsSearching(true);
    setSearchError(null);

    try {
      const response = await searchScenesSemantic(cleaned, photos);
      setSemanticMatches(response.matches);
      setSuggestions(response.suggestions);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Scene search failed.");
      setSemanticMatches(null);
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      const q = initialQuery.trim();
      onConsumeInitialQuery?.();
      void runSemanticSearch(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const hasFacetFilter =
    settingFilter !== "all" || timeFilter !== "all" || favoritesOnly;

  const displayedResults = useMemo(() => {
    const trimmed = query.trim();

    let items: Array<{ photo: PhotoRecord; reason?: string }> = [];
    if (trimmed) {
      const sourceMatches =
        semanticMatches !== null ? semanticMatches : localSceneMatch(trimmed, photos);
      for (const m of sourceMatches) {
        const photo = photoMap.get(m.id);
        if (photo) items.push({ photo, reason: m.reason });
      }
    } else if (hasFacetFilter) {
      items = photos.map((photo) => ({ photo }));
    }

    return items.filter(({ photo }) => {
      if (settingFilter !== "all" && photo.setting !== settingFilter) return false;
      if (timeFilter !== "all" && photo.timeOfDay !== timeFilter) return false;
      if (favoritesOnly && !photo.favorite) return false;
      return true;
    });
  }, [query, semanticMatches, photos, photoMap, hasFacetFilter, settingFilter, timeFilter, favoritesOnly]);

  const clearAll = () => {
    setQuery("");
    setSemanticMatches(null);
    setSuggestions([]);
    setSearchError(null);
    setSettingFilter("all");
    setTimeFilter("all");
    setFavoritesOnly(false);
    setSavedAlbumMsg(null);
    inputRef.current?.focus();
  };

  return (
    <section className="space-y-6 pb-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
          Search by Scene
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Describe what you remember — lighting, places, objects, weather, or mood.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSemanticSearch(query);
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSemanticMatches(null);
              setSearchError(null);
              setSavedAlbumMsg(null);
            }}
            placeholder={
              listening
                ? "Listening... describe a scene"
                : "Try: rainy night street, golden hour beach, morning coffee..."
            }
            aria-label="Search photos by scene"
            className="min-h-[48px] w-full rounded-xl border border-zinc-200 bg-white pl-11 pr-20 text-[15px] text-zinc-900 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
            {query && (
              <button
                type="button"
                onClick={clearAll}
                aria-label="Clear search"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleVoiceSearch}
              aria-label={listening ? "Stop voice search" : "Search by voice"}
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                listening
                  ? "bg-red-600 text-white"
                  : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <button
          type="submit"
          disabled={!query.trim() || isSearching}
          className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {isSearching ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Searching
            </>
          ) : (
            <>
              Search Scenes
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center rounded-xl bg-zinc-200/70 p-1">
          {(["all", "outdoor", "indoor"] as const).map((val) => (
            <button
              key={val}
              type="button"
              onClick={() => setSettingFilter(val)}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                settingFilter === val
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              {val === "all" ? "All settings" : val}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by lighting time"
          value={timeFilter}
          onChange={(e) => setTimeFilter(e.target.value as TimeOfDay | "all")}
          className="min-h-[42px] rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 focus:border-blue-600 focus:outline-none cursor-pointer"
        >
          {TIME_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setFavoritesOnly((v) => !v)}
          className={`min-h-[42px] rounded-xl border px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            favoritesOnly
              ? "border-zinc-900 bg-zinc-900 text-white"
              : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
          }`}
        >
          Favorites only
        </button>

        {(hasFacetFilter || query) && (
          <button
            type="button"
            onClick={clearAll}
            className="min-h-[42px] px-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 cursor-pointer whitespace-nowrap shrink-0"
          >
            Reset
          </button>
        )}
      </div>

      {searchError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {searchError} Showing direct tag and description matches instead.
        </div>
      )}

      {!query.trim() && !hasFacetFilter ? (
        <div className="grid gap-8 pt-2 md:grid-cols-2">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900">Try searching a scene</h2>
            <div className="flex flex-col divide-y divide-zinc-200/80 rounded-2xl border border-zinc-200 bg-white overflow-hidden">
              {SUGGESTED_SCENE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void runSemanticSearch(prompt)}
                  className="flex min-h-[50px] items-center justify-between px-4 py-3 text-left text-sm text-zinc-800 hover:bg-zinc-50 transition-colors cursor-pointer"
                >
                  <span>{prompt}</span>
                  <ArrowRight className="h-4 w-4 text-zinc-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900">Recent searches</h2>
              {recentSearches.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    clearRecentSearches();
                    setRecentSearches([]);
                  }}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {recentSearches.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-8 text-center">
                <p className="text-sm text-zinc-500">
                  Your recent scene queries will appear here.
                </p>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-zinc-200/80 rounded-2xl border border-zinc-200 bg-white overflow-hidden">
                {recentSearches.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => void runSemanticSearch(item)}
                    className="flex min-h-[50px] items-center gap-3 px-4 py-3 text-left text-sm text-zinc-800 hover:bg-zinc-50 transition-colors cursor-pointer"
                  >
                    <Clock className="h-4 w-4 text-zinc-400 shrink-0" />
                    <span className="truncate">{item}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2.5">
            <p className="text-sm text-zinc-600 tabular-nums">
              {isSearching ? (
                "Matching scenes across your library..."
              ) : (
                <>
                  <span className="font-semibold text-zinc-900">{displayedResults.length}</span>{" "}
                  {displayedResults.length === 1 ? "match" : "matches"}
                  {query.trim() && semanticMatches !== null && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span>ranked by scene meaning</span>
                    </>
                  )}
                </>
              )}
            </p>

            {displayedResults.length > 0 && query.trim() && (
              <button
                type="button"
                onClick={() => {
                  const title = query.trim().replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 36);
                  onSaveResultsAsAlbum(
                    title,
                    displayedResults.map((r) => r.photo.id)
                  );
                  setSavedAlbumMsg(`Saved "${title}" to Albums`);
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-white border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Save as Album
              </button>
            )}
          </div>

          {savedAlbumMsg && (
            <p className="rounded-xl bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-700">
              {savedAlbumMsg}
            </p>
          )}

          {suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-zinc-500">Related:</span>
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void runSemanticSearch(s)}
                  className="min-h-[34px] rounded-lg border border-zinc-200 bg-white px-2.5 font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {displayedResults.length === 0 && !isSearching ? (
            <div className="rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center">
              <p className="text-sm font-medium text-zinc-900">No matching scenes found</p>
              <p className="mt-1 text-xs text-zinc-500">
                Try broader words like “water”, “warm”, “outdoor”, or press Search Scenes to run semantic matching.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {displayedResults.map(({ photo, reason }) => (
                <PhotoTile
                  key={photo.id}
                  photo={photo}
                  matchReason={reason || `${photo.sceneCategory} · ${photo.timeOfDay}`}
                  onOpen={onOpenPhoto}
                  onToggleFavorite={onToggleFavorite}
                  onLongPress={onLongPressPhoto}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
