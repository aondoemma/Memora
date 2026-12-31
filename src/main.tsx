import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { NativeAuthBridge } from "./components/NativeAuthBridge";
import { AuthProvider } from "./contexts/AuthContext";
import { SettingsProvider } from "./contexts/SettingsContext";
import "./index.css";

const isNativeAuthRoute =
  typeof window !== "undefined" && window.location.pathname === "/native-auth";

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <SettingsProvider>
      {isNativeAuthRoute ? (
        <NativeAuthBridge />
      ) : (
        <AuthProvider>
          <App />
        </AuthProvider>
      )}
    </SettingsProvider>
  </ErrorBoundary>
);
