import type { ClinicRole } from "../api/types.ts"

export type Capability =
  | "dashboard.view"
  | "patients.view"
  | "patients.manage"
  | "patients.change_op_number"
  | "patient-files.delete_own_staged"
  | "patient-files.delete_saved"
  | "appointments.view"
  | "profile.view"
  | "team.view"
  | "team.manage"
  | "team.manage_roles"
  | "team.manage_admins"
  | "settings.manage"

const STAFF_CAPABILITIES: readonly Capability[] = [
  "dashboard.view",
  "patients.view",
  "patients.manage",
  "patient-files.delete_own_staged",
  "appointments.view",
  "profile.view",
]

const ADMIN_CAPABILITIES: readonly Capability[] = [
  ...STAFF_CAPABILITIES,
  "patients.change_op_number",
  "patient-files.delete_saved",
  "team.view",
  "team.manage",
  "settings.manage",
]

const SUPER_ADMIN_CAPABILITIES: readonly Capability[] = [
  ...ADMIN_CAPABILITIES,
  "team.manage_roles",
  "team.manage_admins",
]

const ROLE_CAPABILITIES: Record<ClinicRole, ReadonlySet<Capability>> = {
  staff: new Set(STAFF_CAPABILITIES),
  admin: new Set(ADMIN_CAPABILITIES),
  super_admin: new Set(SUPER_ADMIN_CAPABILITIES),
}

export function isClinicRole(role: unknown): role is ClinicRole {
  return role === "staff" || role === "admin" || role === "super_admin"
}

export function hasCapability(
  role: ClinicRole | null | undefined,
  capability: Capability
): boolean {
  return isClinicRole(role) && ROLE_CAPABILITIES[role].has(capability)
}

export interface MemberTarget {
  id: string
  role: ClinicRole
  status: "active" | "deactivated"
}

export type MemberAction = "deactivate" | "reactivate" | "promote" | "demote"

export function canManageMember(
  actorRole: ClinicRole | null | undefined,
  actorId: string | null | undefined,
  target: MemberTarget | null | undefined,
  action: MemberAction
): boolean {
  if (!actorId || !target || target.id === actorId) return false
  if (target.role !== "staff" && target.role !== "admin") return false

  switch (action) {
    case "promote":
      return target.role === "staff" && hasCapability(actorRole, "team.manage_roles")
    case "demote":
      return target.role === "admin" && hasCapability(actorRole, "team.manage_roles")
    case "deactivate":
    case "reactivate":
      return target.status === (action === "deactivate" ? "active" : "deactivated") &&
        hasCapability(actorRole, target.role === "admin" ? "team.manage_admins" : "team.manage")
    default:
      return false
  }
}

export interface PatientFileTarget {
  upload_status?: "reserved" | "staged" | "finalized" | "archived" | "deletion_pending"
  uploaded_by?: string | null
}

export function canDeletePatientFile(
  role: ClinicRole | null,
  actorId: string | null,
  target: PatientFileTarget,
): boolean {
  if (target.upload_status === "staged") {
    return Boolean(actorId && target.uploaded_by === actorId) &&
      hasCapability(role, "patient-files.delete_own_staged")
  }
  return hasCapability(role, "patient-files.delete_saved")
}
