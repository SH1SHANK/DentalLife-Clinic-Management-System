import { createContext, useContext } from "react"
import type { AuthState, ClinicRole } from "../api/types.ts"
import {
  canManageMember,
  canDeletePatientFile,
  hasCapability,
  type Capability,
  type MemberAction,
  type MemberTarget,
  type PatientFileTarget,
} from "../model/capabilities.ts"

export interface AuthContextValue {
  state: AuthState
  signOut: () => Promise<void>
  refreshAccess: () => Promise<void>
  completeRecovery: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export interface UseAuthResult extends Omit<AuthContextValue, "state"> {
  state: AuthState
  role: ClinicRole | null
  userId: string | null
  email: string | null
  fullName: string | null
  can: (capability: Capability) => boolean
  canDeletePatientFile: (file: PatientFileTarget) => boolean
  canManage: (
    target: MemberTarget | null | undefined,
    action: MemberAction
  ) => boolean
}

export function useAuth(): UseAuthResult {
  const result = useContext(AuthContext)
  if (!result) throw new Error("useAuth must be used inside AuthProvider")
  const { state } = result
  const role = state.status === "ready" ? state.access.role : null
  const userId = state.status === "ready" ? state.userId : null
  const email =
    state.status === "ready"
      ? state.access.email
      : state.status === "blocked" || state.status === "recovery"
        ? state.email
        : null
  const fullName = state.status === "ready" ? state.access.fullName : null

  return {
    ...result,
    role,
    userId,
    email,
    fullName,
    can: (capability) => hasCapability(role, capability),
    canDeletePatientFile: (file) => canDeletePatientFile(role, userId, file),
    canManage: (target, action) =>
      canManageMember(role, userId, target, action),
  }
}
