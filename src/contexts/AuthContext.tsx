import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { appleProvider, auth, googleProvider } from "../lib/firebase";
import { ensureUserProfile } from "../lib/cloudSync";

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authMethod: "google" | "apple" | "email" | null;
  authError: string | null;
  authNotice: string | null;
  signInWithGoogle: () => Promise<User | null>;
  signInWithApple: () => Promise<User | null>;
  signInWithEmail: (email: string, password: string) => Promise<User | null>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<User | null>;
  resetPassword: (email: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
  refreshVerificationStatus: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  clearAuthMessages: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(err: unknown, providerLabel?: string): string | null {
  const code = (err as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return null;
    case "auth/popup-blocked":
      return "Pop-up was blocked. Allow pop-ups for this site and try again.";
    case "auth/operation-not-allowed":
      return `${providerLabel ?? "This sign-in method"} is not enabled yet. Enable it in Firebase Console → Authentication → Sign-in method.`;
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/weak-password":
      return "Password should be at least 6 characters long.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect email or password. Please try again.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/unauthorized-domain":
      return "This domain isn't authorized for sign-in yet. Add it under Firebase Console → Authentication → Settings → Authorized domains.";
    case "auth/network-request-failed":
      return "Network error. Please check your internet connection.";
    default: {
      const raw = err instanceof Error ? err.message : "";
      if (raw.startsWith("{")) {
        try {
          const parsed = JSON.parse(raw) as { error?: string };
          if (parsed?.error?.toLowerCase().includes("permission")) {
            return "Could not sync account permissions yet. Please try again in a moment.";
          }
          if (parsed?.error) return parsed.error;
        } catch {
          // fall through
        }
      }
      return raw || "Could not complete sign-in.";
    }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [, setUserVersion] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authMethod, setAuthMethod] = useState<"google" | "apple" | "email" | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          console.error("Failed to sync user profile:", err);
        }
      }
    });
    return unsubscribe;
  }, []);

  const clearAuthMessages = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  useEffect(() => {
    type NativeAuthBridge = {
      startGoogleSignIn?: () => void;
      onAuthReady?: () => void;
    };
    const win = window as unknown as {
      MemoraNative?: NativeAuthBridge;
      memoraCompleteNativeGoogleAuth?: (payload: {
        idToken?: string;
        accessToken?: string;
      }) => Promise<void>;
    };

    win.memoraCompleteNativeGoogleAuth = async (payload) => {
      const idToken = typeof payload?.idToken === "string" && payload.idToken ? payload.idToken : null;
      const accessToken =
        typeof payload?.accessToken === "string" && payload.accessToken
          ? payload.accessToken
          : null;
      if (!idToken && !accessToken) return;

      setSigningIn(true);
      setAuthMethod("google");
      setAuthError(null);
      setAuthNotice(null);
      try {
        const credential = GoogleAuthProvider.credential(idToken, accessToken);
        const result = await signInWithCredential(auth, credential);
        if (result.user.emailVerified) {
          await ensureUserProfile(result.user);
        }
      } catch (err) {
        setAuthError(formatAuthError(err, "Google Sign-In"));
      } finally {
        setSigningIn(false);
        setAuthMethod(null);
      }
    };

    try {
      win.MemoraNative?.onAuthReady?.();
    } catch {
      // ignore
    }

    return () => {
      delete win.memoraCompleteNativeGoogleAuth;
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    const win =
      typeof window !== "undefined"
        ? (window as unknown as { MemoraNative?: { startGoogleSignIn?: () => void } })
        : null;
    if (win?.MemoraNative?.startGoogleSignIn) {
      setAuthError(null);
      setAuthNotice(null);
      setSigningIn(true);
      setAuthMethod("google");
      try {
        win.MemoraNative.startGoogleSignIn();
        // Reset spinner after a few seconds in case the user cancels Chrome without returning
        window.setTimeout(() => {
          setSigningIn(false);
          setAuthMethod(null);
        }, 6000);
      } catch {
        setSigningIn(false);
        setAuthMethod(null);
        setAuthError("Could not open Google sign-in. Please try again.");
      }
      return null;
    }

    setSigningIn(true);
    setAuthMethod("google");
    setAuthError(null);
    setAuthNotice(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user.emailVerified) {
        await ensureUserProfile(result.user);
      }
      return result.user;
    } catch (err) {
      setAuthError(formatAuthError(err, "Google Sign-In"));
      return null;
    } finally {
      setSigningIn(false);
      setAuthMethod(null);
    }
  }, []);

  const signInWithApple = useCallback(async (): Promise<User | null> => {
    setSigningIn(true);
    setAuthMethod("apple");
    setAuthError(null);
    setAuthNotice(null);
    try {
      const result = await signInWithPopup(auth, appleProvider);
      if (result.user.emailVerified) {
        await ensureUserProfile(result.user);
      }
      return result.user;
    } catch (err) {
      setAuthError(formatAuthError(err, "Apple Sign-In"));
      return null;
    } finally {
      setSigningIn(false);
      setAuthMethod(null);
    }
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<User | null> => {
      setSigningIn(true);
      setAuthMethod("email");
      setAuthError(null);
      setAuthNotice(null);
      try {
        const result = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (result.user.emailVerified) {
          await ensureUserProfile(result.user);
        }
        return result.user;
      } catch (err) {
        setAuthError(formatAuthError(err, "Email/Password sign-in"));
        return null;
      } finally {
        setSigningIn(false);
        setAuthMethod(null);
      }
    },
    []
  );

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string): Promise<User | null> => {
      setSigningIn(true);
      setAuthMethod("email");
      setAuthError(null);
      setAuthNotice(null);
      try {
        const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = name.trim();
        if (cleanName) {
          await updateProfile(result.user, { displayName: cleanName });
        }
        try {
          await sendEmailVerification(result.user);
          setAuthNotice("Verification link sent! Confirm your email to turn on cloud sync.");
        } catch {
          // Non-fatal if verification email rate-limited
        }
        setUser(auth.currentUser);
        setUserVersion((v) => v + 1);
        return result.user;
      } catch (err) {
        setAuthError(formatAuthError(err, "Email/Password sign-up"));
        return null;
      } finally {
        setSigningIn(false);
        setAuthMethod(null);
      }
    },
    []
  );

  const resetPassword = useCallback(async (email: string): Promise<boolean> => {
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setAuthNotice("Password reset link sent. Check your inbox.");
      return true;
    } catch (err) {
      setAuthError(formatAuthError(err, "Password reset"));
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthNotice("Verification email sent. Check your inbox and spam folder.");
      return true;
    } catch (err) {
      setAuthError(formatAuthError(err, "Email verification"));
      return false;
    }
  }, []);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      await reload(auth.currentUser);
      const refreshed = auth.currentUser;
      setUser(refreshed);
      setUserVersion((v) => v + 1);
      if (refreshed?.emailVerified) {
        await ensureUserProfile(refreshed);
        setAuthNotice("Email verified! Cloud sync is now active.");
        return true;
      }
      setAuthNotice("Not verified yet. Open the link we emailed you and try again.");
      return false;
    } catch (err) {
      setAuthError(formatAuthError(err));
      return false;
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signOut(auth);
    } catch (err) {
      setAuthError(formatAuthError(err));
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authMethod,
        authError,
        authNotice,
        signInWithGoogle,
        signInWithApple,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        resendVerificationEmail,
        refreshVerificationStatus,
        signOutUser,
        clearAuthMessages,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
