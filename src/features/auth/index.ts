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
  deletePasskey,
  isPasskeySupported,
  listPasskeys,
  registerPasskey,
  renamePasskey,
  requestEmailChange,
  signInWithGoogle,
  signInWithPasskey,
  signOutOtherDevices,
  signOutEverywhere,
  type PasskeyRecord,
} from "./api/auth.ts"
export { captureReturnTo, consumeReturnTo } from "./model/return-to.ts"
export { PasswordStrengthMeter, type PasswordRequirement } from "./components/PasswordStrength.tsx"
