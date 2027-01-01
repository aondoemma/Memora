import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { ProPlanModal } from "../components/ProPlanModal";
import {
  PLAN_LIMITS,
  canUseAiTag,
  canUseAskMessage,
  incrementAiTagUsageStorage,
  incrementAskUsageStorage,
  loadDailyUsage,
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
  openProModal: (reason?: ProFeatureKey) => void;
  closeProModal: () => void;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children }: { children: ReactNode }) {
  // Default strictly to "free" until real Samsung Galaxy Store / payment receipt verification is connected.
  const plan: PlanTier = "free";
  const isPro = false;
  const limits = PLAN_LIMITS[plan];

  const [usage, setUsage] = useState<DailyUsage>(() => loadDailyUsage());
  const [cloudPhotoCount, setCloudPhotoCount] = useState(0);
  const [proModalOpen, setProModalOpen] = useState(false);
  const [proModalReason, setProModalReason] = useState<ProFeatureKey>("general");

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

  const openProModal = useCallback((reason: ProFeatureKey = "general") => {
    setUsage(loadDailyUsage());
    setProModalReason(reason);
    setProModalOpen(true);
  }, []);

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
