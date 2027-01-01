import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LegalPage } from "./components/LegalPage";
import { NativeAuthBridge } from "./components/NativeAuthBridge";
import { UpgradePage } from "./components/UpgradePage";
import { AuthProvider } from "./contexts/AuthContext";
import { PlanProvider } from "./contexts/PlanContext";
import { SettingsProvider } from "./contexts/SettingsContext";
import "./index.css";

const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
const isNativeAuthRoute = pathname === "/native-auth";
const isPrivacyRoute = pathname === "/privacy" || pathname === "/privacy/";
const isTermsRoute = pathname === "/terms" || pathname === "/terms/";
const isUpgradeRoute = pathname === "/upgrade" || pathname === "/upgrade/";

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <SettingsProvider>
      {isNativeAuthRoute ? (
        <NativeAuthBridge />
      ) : isPrivacyRoute ? (
        <LegalPage initialTab="privacy" />
      ) : isTermsRoute ? (
        <LegalPage initialTab="terms" />
      ) : isUpgradeRoute ? (
        <UpgradePage />
      ) : (
        <AuthProvider>
          <PlanProvider>
            <App />
          </PlanProvider>
        </AuthProvider>
      )}
    </SettingsProvider>
  </ErrorBoundary>
);
