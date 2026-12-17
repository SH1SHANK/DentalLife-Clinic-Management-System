export { OnboardingGate } from "./components/OnboardingGate.tsx"
export {
  ONBOARDING_CUTOFF,
  completeOnboarding,
  consumeOnboardingJustAccepted,
  peekOnboardingJustAccepted,
  getJoinedAt,
  getOnboardingState,
  isAutoEligibleForOnboarding,
  markOnboardingJustAccepted,
  onboardingStorageKey,
  requestTourReplay,
  requestTourReplay as startTourReplay,
  resetOnboarding,
  sanitizeOnboardingState,
  setOnboardingState,
} from "./api/onboarding-state.ts"
export { ONBOARDING_LANDING_PATHS, ONBOARDING_MAX_STEP } from "./model/onboarding.ts"
export type {
  OnboardingEligibilityInput,
  OnboardingState,
  OnboardingStatus,
} from "./model/onboarding.ts"
export {
  fireFirstWorkspaceAction,
  type FirstWorkspaceAction,
} from "./api/first-workspace-action.ts"
export { TourHost } from "./engine/TourHost.tsx"
export {
  TOUR_START_FLAG_KEY,
  isTourCompleted,
} from "./engine/persistence.ts"
export type {
  ChapterDef,
  TourPhase,
} from "./engine/types.ts"
export { TOUR_CHAPTERS, resolveTourChapters, WelcomeStep } from "./engine/chapters.tsx"
