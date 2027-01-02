import { useEffect, useState } from "react";
import { GoogleAuthProvider, signInWithPopup, signOut } from "firebase/auth";
import { ArrowRight, Loader2 } from "lucide-react";
import firebaseConfig from "../../firebase-applet-config.json";
import { auth, googleProvider } from "../lib/firebase";
import { BrandLogo } from "./BrandLogo";

const STATE_STORAGE_KEY = "memora:native-auth-state";

function sanitizeState(raw: string | null): string {
  return (raw ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
}

function buildIntentUrl(state: string, idToken: string, accessToken = ""): string {
  const query = new URLSearchParams();
  if (state) query.set("state", state);
  if (idToken) query.set("idToken", idToken);
  if (accessToken) query.set("accessToken", accessToken);
  return `intent://auth?${query.toString()}#Intent;scheme=memora;package=com.aondoaver.memora;end`;
}

function readStoredState(): string {
  try {
    return sanitizeState(localStorage.getItem(STATE_STORAGE_KEY));
  } catch {
    return "";
  }
}

function saveStoredState(state: string): void {
  try {
    if (state) localStorage.setItem(STATE_STORAGE_KEY, state);
  } catch {
    // ignore storage errors
  }
}

function clearStoredState(): void {
  try {
    localStorage.removeItem(STATE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function NativeAuthBridge() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returnUrl, setReturnUrl] = useState<string | null>(null);

  const searchParams = new URLSearchParams(window.location.search);
  const queryState = sanitizeState(searchParams.get("state"));

  useEffect(() => {
    if (queryState) {
      saveStoredState(queryState);
    }

    const hashRaw = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : "";
    if (!hashRaw) return;

    const hashParams = new URLSearchParams(hashRaw);
    const oauthError = hashParams.get("error");
    const oauthErrorDesc = hashParams.get("error_description");
    const idToken = hashParams.get("id_token") ?? "";
    const returnedState = sanitizeState(hashParams.get("state"));

    // Scrub tokens/errors from URL bar and Chrome history right away
    window.history.replaceState({}, "", "/native-auth");

    if (oauthError) {
      setError(oauthErrorDesc || `Google sign-in returned: ${oauthError}`);
      return;
    }

    if (!idToken) return;

    const expectedState = readStoredState();
    if (expectedState && returnedState && returnedState !== expectedState) {
      setError("Sign-in session expired or did not match. Please return to Memora and try again.");
      return;
    }

    const finalState = returnedState || expectedState;
    clearStoredState();

    const intentUrl = buildIntentUrl(finalState, idToken);
    setReturnUrl(intentUrl);
    window.location.href = intentUrl;
  }, [queryState]);

  const handleDirectGoogleRedirect = () => {
    setLoading(true);
    setError(null);

    const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId ?? "";
    if (!clientId) {
      setLoading(false);
      setError("Google sign-in client ID is not configured.");
      return;
    }

    const stateToUse = queryState || readStoredState();
    if (stateToUse) {
      saveStoredState(stateToUse);
    }

    const nonce =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

    const redirectUri = `${window.location.origin}/native-auth`;
    const authParams = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "id_token",
      scope: "openid email profile",
      prompt: "select_account",
      nonce,
      ...(stateToUse ? { state: stateToUse } : {}),
    });

    // Full-page redirect avoids Chrome popup/sessionStorage partitioning bugs
    window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`;
  };

  const handlePopupFallback = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      const idToken = cred?.idToken ?? "";
      const accessToken = cred?.accessToken ?? "";

      if (!idToken && !accessToken) {
        setError("Could not read Google sign-in token. Please try again.");
        return;
      }

      const finalState = queryState || readStoredState();
      clearStoredState();
      const intentUrl = buildIntentUrl(finalState, idToken, accessToken);
      setReturnUrl(intentUrl);

      // Clear Chrome bridge session so Chrome doesn't hold extra credentials
      void signOut(auth).catch(() => {});
      window.location.href = intentUrl;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : "Could not complete Google sign-in.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F8] dark:bg-[#0B0D12] text-zinc-900 dark:text-zinc-100 flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141821] p-7 shadow-sm text-center space-y-5">
        <div className="flex justify-center">
          <div className="rounded-2xl shadow-md">
            <BrandLogo size={56} />
          </div>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-bold tracking-tight">
            {returnUrl ? "Signed in!" : "Sign in to Memora"}
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
            {returnUrl
              ? "Returning you to the Memora app now. If it didn't open automatically, tap the button below."
              : "Tap below to choose your Google account, and we'll take you right back into the Memora app."}
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 text-left break-words">
            {error}
          </div>
        )}

        {returnUrl ? (
          <a
            href={returnUrl}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
          >
            Return to Memora
            <ArrowRight className="h-4 w-4" />
          </a>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handlePopupFallback()}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C2130] px-4 text-sm font-medium text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-[#23293A] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              ) : (
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
              )}
              Continue with Google
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleDirectGoogleRedirect}
              className="w-full py-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 disabled:opacity-50 transition-colors cursor-pointer"
            >
              Having trouble? Try direct sign-in
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
