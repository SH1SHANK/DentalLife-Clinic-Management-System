export { AccessStatusScreen } from "./components/AccessStatusScreen.tsx"
export { LoginCard } from "./components/LoginCard.tsx"
export type { ClinicRole } from "./api/types.ts"
export { AuthProvider } from "./providers/AuthProvider.tsx"
export { AuthTelemetryBridge } from "./api/telemetry-bridge.tsx"
export { useAuth, type UseAuthResult } from "./providers/auth-context.ts"
export { hasCapability } from "./model/capabilities.ts"
export type {
  Capability,
  MemberAction,
} from "./model/capabilities.ts"
export {
  authCallbackError,
  changeUserPassword,
  classifyPasskeyError,
  clearGoogleSignInIntent,
  consumeGoogleSignInIntent,
  deletePasskey,
  isConditionalMediationSupported,
  isPasskeySupported,
  listPasskeys,
  markGoogleSignInIntent,
  registerPasskey,
  renamePasskey,
  requestEmailChange,
  signInWithGoogle,
  signInWithPasskey,
  signOutOtherDevices,
  signOutEverywhere,
  type PasskeyErrorKind,
  type PasskeyRecord,
} from "./api/auth.ts"
export {
  getPasskeyAdoptionState,
  recordPasskeyCompleted,
  recordPasskeyDismissed,
  recordPasskeyPromptShown,
  sanitizePasskeyAdoptionState,
  shouldPromptPasskey,
  type PasskeyAdoptionState,
  type PasskeyAdoptionStatus,
} from "./api/passkey-adoption.ts"
export {
  usePasskeyRegistration,
  type PasskeyRegistrationOutcome,
  type PasskeyRegistrationPhase,
  type PasskeyRegistrationSurface,
} from "./providers/use-passkey-registration.ts"
export {
  PasskeyAdoptionPanel,
  type PasskeyAdoptionPanelProps,
  type PasskeyAdoptionSurface,
} from "./components/PasskeyAdoptionPanel.tsx"
export {
  PasskeyAdoptionModal,
  type PasskeyAdoptionModalProps,
} from "./components/PasskeyAdoptionModal.tsx"
export { PasskeyAdoptionGate } from "./components/PasskeyAdoptionGate.tsx"
export { captureReturnTo, consumeReturnTo } from "./model/return-to.ts"
export { PasswordStrengthMeter, type PasswordRequirement } from "./components/PasswordStrength.tsx"
