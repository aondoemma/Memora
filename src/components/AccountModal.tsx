import { useState } from "react";
import { Cloud, CloudOff, Loader2, LogOut, RefreshCw, UploadCloud, X } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  localPhotoCount: number;
  localAlbumCount: number;
  syncing: boolean;
  syncStatus: string | null;
  lastSyncedAt: number | null;
  onSyncLocalToCloud: () => Promise<void>;
  onPullFromCloud: () => Promise<void>;
}

export function AccountModal({
  open,
  onClose,
  localPhotoCount,
  localAlbumCount,
  syncing,
  syncStatus,
  lastSyncedAt,
  onSyncLocalToCloud,
  onPullFromCloud,
}: AccountModalProps) {
  const { user, signingIn, authError, signInWithGoogle, signOutUser, clearAuthError } = useAuth();
  const [avatarFailed, setAvatarFailed] = useState(false);

  if (!open) return null;

  const initials = (user?.displayName ?? user?.email ?? "M")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const lastSyncedLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "Not synced yet in this session";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Memora Account & Cloud Sync"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white shadow-xl overflow-hidden max-h-[88vh] flex flex-col"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="h-1.5 w-10 rounded-full bg-zinc-300" />
        </div>

        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">Account &amp; Cloud Sync</h2>
            <p className="text-xs text-zinc-500">Access your organized library on any device</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account panel"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          {authError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-start justify-between gap-2">
              <span>{authError}</span>
              <button
                type="button"
                onClick={clearAuthError}
                aria-label="Dismiss error"
                className="text-red-500 hover:text-red-800 cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {!user ? (
            <div className="space-y-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                <Cloud className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-zinc-900">
                  Sign in with Google
                </h3>
                <p className="mt-1.5 text-sm text-zinc-600 leading-relaxed">
                  Save your albums, favorites, scene index, and compact photo backups to your personal Memora account so you can open them even without this device.
                </p>
              </div>

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-3 rounded-xl border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-900 hover:bg-zinc-50 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {signingIn ? (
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
                {signingIn ? "Signing in..." : "Continue with Google"}
              </button>

              <p className="text-xs text-zinc-500 flex items-start gap-2">
                <CloudOff className="h-3.5 w-3.5 mt-0.5 shrink-0 text-zinc-400" />
                <span>
                  Right now {localPhotoCount} {localPhotoCount === 1 ? "photo" : "photos"} and {localAlbumCount} {localAlbumCount === 1 ? "album" : "albums"} are stored only on this device.
                </span>
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center gap-3.5 rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
                {user.photoURL && !avatarFailed ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName ?? "Profile avatar"}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="h-12 w-12 rounded-full object-cover border border-zinc-200 shrink-0"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                    {initials}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-zinc-900">
                    {user.displayName ?? "Memora Account"}
                  </p>
                  <p className="truncate text-xs text-zinc-500">{user.email}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Cloud sync active · {lastSyncedLabel}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void onSyncLocalToCloud()}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {syncing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UploadCloud className="h-4 w-4" />
                  )}
                  Back up this device to cloud
                </button>

                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void onPullFromCloud()}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
                  Refresh library from cloud
                </button>
              </div>

              {syncStatus && (
                <p className="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200/70 rounded-xl px-3.5 py-2">
                  {syncStatus}
                </p>
              )}

              <p className="text-xs text-zinc-500 leading-relaxed">
                New uploads, favorites, albums, and scene tags sync automatically to your account. Uploaded photos back up as compact previews (~960px JPEG) so they load quickly on any other phone or computer.
              </p>

              <div className="border-t border-zinc-200 pt-3 flex items-center justify-between">
                <span className="text-xs text-zinc-500 tabular-nums">
                  {localPhotoCount} photos · {localAlbumCount} albums
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await signOutUser();
                    onClose();
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
