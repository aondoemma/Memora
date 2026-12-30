import { useState, type FormEvent } from "react";
import { ArrowLeft, Eye, EyeOff, Loader2, Moon, Sun, X } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useSettings } from "../contexts/SettingsContext";
import { BrandLogo } from "./BrandLogo";
import { LegalModal, type LegalTab } from "./LegalModal";

type AuthMode = "signin" | "signup" | "reset";

const SHOWCASE_PHOTOS = [
  {
    src: "/src/assets/images/scene_coastal_sunset_1798646171658.jpg",
    label: "Golden Hour Cove",
    scene: "Coast & Beach",
  },
  {
    src: "/src/assets/images/scene_rainy_tokyo_night_1798646172527.jpg",
    label: "Rainy Lantern Alley",
    scene: "Night & Lights",
  },
  {
    src: "/src/assets/images/scene_mountain_trail_1798646172182.jpg",
    label: "Misty Alpine Ridge",
    scene: "Mountains & Nature",
  },
  {
    src: "/src/assets/images/scene_artisan_breakfast_1798646171696.jpg",
    label: "Morning Pour-Over",
    scene: "Food & Dining",
  },
];

export function AuthGateScreen() {
  const {
    signingIn,
    authMethod,
    authError,
    authNotice,
    signInWithGoogle,
    signInWithApple,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    clearAuthMessages,
  } = useAuth();
  const { resolvedTheme, toggleThemeQuick } = useSettings();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>("privacy");

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setLocalError(null);
    clearAuthMessages();
  };

  const openLegal = (tab: LegalTab) => {
    setLegalTab(tab);
    setLegalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthMessages();

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setLocalError("Please enter a valid email address.");
      return;
    }

    if (mode === "reset") {
      await resetPassword(cleanEmail);
      return;
    }

    if (password.length < 6) {
      setLocalError("Password must be at least 6 characters.");
      return;
    }

    if (mode === "signup") {
      if (!name.trim()) {
        setLocalError("Please enter your name.");
        return;
      }
      await signUpWithEmail(name, cleanEmail, password);
    } else {
      await signInWithEmail(cleanEmail, password);
    }
  };

  const activeError = localError ?? authError;

  return (
    <div className="min-h-screen bg-[#F7F7F8] text-zinc-900 flex flex-col">
      {/* Minimal top strip with logo + theme toggle */}
      <header className="flex items-center justify-between px-5 py-4 lg:px-10">
        <BrandLogo size={28} withWordmark />
        <button
          type="button"
          onClick={toggleThemeQuick}
          aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4 text-zinc-600" />
          )}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 pb-10 pt-2 lg:px-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Desktop Editorial Visual Column */}
          <div className="hidden lg:flex lg:col-span-6 flex-col gap-6">
            <div>
              <h1 className="text-4xl font-bold tracking-tight text-zinc-900 leading-[1.12]">
                Find any photo just by describing the scene.
              </h1>
              <p className="mt-3 text-base text-zinc-600 leading-relaxed max-w-md">
                Memora organizes your photos automatically, lets you search by memory, and keeps your library ready on every device you sign into.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              {SHOWCASE_PHOTOS.map((item) => (
                <figure
                  key={item.src}
                  className="group relative overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm aspect-[4/3]"
                >
                  <img
                    src={item.src}
                    alt={item.label}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent px-3.5 pb-2.5 pt-8">
                    <p className="text-xs font-semibold text-white">{item.label}</p>
                    <p className="text-[11px] text-white/80">{item.scene}</p>
                  </div>
                </figure>
              ))}
            </div>
          </div>

          {/* Auth Card Column */}
          <div className="w-full max-w-md mx-auto lg:col-span-6 lg:max-w-[430px]">
            <div className="lg:hidden text-center mb-6">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
                Your memories, organized by scene
              </h1>
              <p className="mt-1.5 text-sm text-zinc-600">
                Sign in to access your Memora library across devices.
              </p>
            </div>

            <div className="rounded-3xl border border-zinc-200 bg-white p-6 sm:p-7 shadow-sm space-y-5">
              {mode === "reset" ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => switchMode("signin")}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 cursor-pointer mb-1"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to sign in
                  </button>
                  <h2 className="text-xl font-semibold text-zinc-900">Reset password</h2>
                  <p className="text-xs text-zinc-500">
                    Enter your email and we&apos;ll send you a reset link.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 rounded-xl bg-zinc-100 p-1">
                    <button
                      type="button"
                      onClick={() => switchMode("signin")}
                      className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                        mode === "signin"
                          ? "bg-white text-zinc-900 shadow-xs"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode("signup")}
                      className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                        mode === "signup"
                          ? "bg-white text-zinc-900 shadow-xs"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      Create Account
                    </button>
                  </div>

                  {/* OAuth Providers: Google & Apple */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={() => void signInWithGoogle()}
                      className="w-full min-h-[46px] inline-flex items-center justify-center gap-3 rounded-xl border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-900 hover:bg-zinc-50 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {signingIn && authMethod === "google" ? (
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                      ) : (
                        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                          />
                        </svg>
                      )}
                      {mode === "signup" ? "Sign up with Google" : "Continue with Google"}
                    </button>

                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={() => void signInWithApple()}
                      className="w-full min-h-[46px] inline-flex items-center justify-center gap-3 rounded-xl border border-zinc-900 bg-black px-4 text-sm font-medium text-white hover:bg-zinc-900 dark:border-white/20 dark:bg-white dark:text-black dark:hover:bg-zinc-200 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {signingIn && authMethod === "apple" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current shrink-0" aria-hidden="true">
                          <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
                        </svg>
                      )}
                      {mode === "signup" ? "Sign up with Apple" : "Continue with Apple"}
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="h-px flex-1 bg-zinc-200" />
                    <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      or email
                    </span>
                    <span className="h-px flex-1 bg-zinc-200" />
                  </div>
                </>
              )}

              {activeError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-start justify-between gap-2 overflow-hidden">
                  <span className="min-w-0 flex-1 break-words leading-relaxed">
                    {activeError}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalError(null);
                      clearAuthMessages();
                    }}
                    aria-label="Dismiss error"
                    className="shrink-0 opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {authNotice && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-700 break-words leading-relaxed">
                  {authNotice}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
                {mode === "signup" && (
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-medium text-zinc-700 mb-1.5">
                      Full name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full min-h-[44px] rounded-xl border border-zinc-300 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-700 mb-1.5">
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full min-h-[44px] rounded-xl border border-zinc-300 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>

                {mode !== "reset" && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="auth-password" className="text-xs font-medium text-zinc-700">
                        Password
                      </label>
                      {mode === "signin" && (
                        <button
                          type="button"
                          onClick={() => switchMode("reset")}
                          className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={mode === "signup" ? "new-password" : "current-password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === "signup" ? "At least 6 characters" : "Enter your password"}
                        className="w-full min-h-[44px] rounded-xl border border-zinc-300 bg-zinc-50 pl-3.5 pr-11 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-800 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {signingIn && authMethod === "email" && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  {mode === "signup"
                    ? "Create Memora Account"
                    : mode === "reset"
                    ? "Send Reset Link"
                    : "Sign In"}
                </button>
              </form>

              <p className="text-center text-[11px] leading-relaxed text-zinc-500">
                By continuing, you agree to Memora&apos;s{" "}
                <button
                  type="button"
                  onClick={() => openLegal("terms")}
                  className="font-medium text-zinc-700 underline underline-offset-2 hover:text-blue-600 cursor-pointer"
                >
                  Terms of Service
                </button>{" "}
                and{" "}
                <button
                  type="button"
                  onClick={() => openLegal("privacy")}
                  className="font-medium text-zinc-700 underline underline-offset-2 hover:text-blue-600 cursor-pointer"
                >
                  Privacy Policy
                </button>
                .
              </p>
            </div>
          </div>
        </div>
      </main>

      <LegalModal
        open={legalOpen}
        initialTab={legalTab}
        onClose={() => setLegalOpen(false)}
      />
    </div>
  );
}
