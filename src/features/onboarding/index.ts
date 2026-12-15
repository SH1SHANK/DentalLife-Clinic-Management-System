export { OnboardingPage } from "./pages/OnboardingPage.tsx"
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
