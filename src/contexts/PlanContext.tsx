import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { onAuthStateChanged } from "firebase/auth";
import { ProPlanModal } from "../components/ProPlanModal";
import { fetchServerPlanStatus } from "../lib/api";
import { auth } from "../lib/firebase";
import {
  PLAN_LIMITS,
  canUseAiTag,
  canUseAskMessage,
  incrementAiTagUsageStorage,
  incrementAskUsageStorage,
  loadDailyUsage,
  saveDailyUsage,
  type DailyUsage,
  type PlanLimits,
  type PlanTier,
  type ProFeatureKey,
} from "../lib/plan";

interface PlanContextValue {
  plan: PlanTier;
  isPro: boolean;
  limits: PlanLimits;
  usage: DailyUsage;
  cloudPhotoCount: number;
  setCloudPhotoCount: (count: number) => void;
  canAiTag: boolean;
  canAsk: boolean;
  recordAiTag: () => DailyUsage;
  recordAskMessage: () => DailyUsage;
  syncUsageFromServer: (usage: DailyUsage) => void;
  refreshPlanStatus: () => Promise<void>;
  openProModal: (reason?: ProFeatureKey) => void;
  closeProModal: () => void;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children }: { children: ReactNode }) {
  // Always default strictly to "free" until server verifies an active Pro entitlement.
  const [plan, setPlan] = useState<PlanTier>("free");
  const isPro = plan === "pro";
  const limits = PLAN_LIMITS[plan];

  const [usage, setUsage] = useState<DailyUsage>(() => loadDailyUsage());
  const [cloudPhotoCount, setCloudPhotoCount] = useState(0);
  const [proModalOpen, setProModalOpen] = useState(false);
  const [proModalReason, setProModalReason] = useState<ProFeatureKey>("general");

  const syncUsageFromServer = useCallback((nextUsage: DailyUsage) => {
    if (!nextUsage || typeof nextUsage.aiTags !== "number" || typeof nextUsage.askMessages !== "number") {
      return;
    }
    const clean: DailyUsage = {
      date: nextUsage.date || loadDailyUsage().date,
      aiTags: Math.max(0, Math.floor(nextUsage.aiTags)),
      askMessages: Math.max(0, Math.floor(nextUsage.askMessages)),
    };
    saveDailyUsage(clean);
    setUsage(clean);
  }, []);

  const refreshPlanStatus = useCallback(async () => {
    try {
      const server = await fetchServerPlanStatus();
      setPlan(server.plan);
      syncUsageFromServer(server.usage);
    } catch {
      // Keep strict current state if offline; server enforces caps on every API request
    }
  }, [syncUsageFromServer]);

  useEffect(() => {
    void refreshPlanStatus();
    const unsub = onAuthStateChanged(auth, () => {
      void refreshPlanStatus();
    });
    return () => unsub();
  }, [refreshPlanStatus]);

  const recordAiTag = useCallback(() => {
    const next = incrementAiTagUsageStorage();
    setUsage(next);
    return next;
  }, []);

  const recordAskMessage = useCallback(() => {
    const next = incrementAskUsageStorage();
    setUsage(next);
    return next;
  }, []);

  const openProModal = useCallback(
    (reason: ProFeatureKey = "general") => {
      setUsage(loadDailyUsage());
      setProModalReason(reason);
      setProModalOpen(true);
      void refreshPlanStatus();
    },
    [refreshPlanStatus]
  );

  const closeProModal = useCallback(() => {
    setProModalOpen(false);
  }, []);

  const canAiTag = canUseAiTag(plan, usage);
  const canAsk = canUseAskMessage(plan, usage);

  return (
    <PlanContext.Provider
      value={{
        plan,
        isPro,
        limits,
        usage,
        cloudPhotoCount,
        setCloudPhotoCount,
        canAiTag,
        canAsk,
        recordAiTag,
        recordAskMessage,
        syncUsageFromServer,
        refreshPlanStatus,
        openProModal,
        closeProModal,
      }}
    >
      {children}
      <ProPlanModal
        open={proModalOpen}
        reason={proModalReason}
        plan={plan}
        usage={usage}
        cloudPhotoCount={cloudPhotoCount}
        onClose={closeProModal}
      />
    </PlanContext.Provider>
  );
}

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext);
  if (!ctx) {
    throw new Error("usePlan must be used inside PlanProvider");
  }
  return ctx;
}
