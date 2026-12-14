import { hasCapability, type Capability } from "@/features/auth"
import type { ClinicRole } from "@/shared/lib/clinic-role"

/** Human-readable labels for every capability in the enforced permission model. */
export const CAPABILITY_LABELS: Record<Capability, string> = {
  "dashboard.view": "View the Today dashboard",
  "patients.view": "View patient records",
  "patients.manage": "Register and edit patients, record visits",
  "patients.change_op_number": "Change patient OP numbers",
  "patient-files.delete_saved": "Delete saved patient files",
  "appointments.view": "View and manage appointments",
  "profile.view": "Manage their own profile",
  "team.view": "View Team & Access",
  "team.manage": "Invite staff and review access requests",
  "team.manage_roles": "Promote members to Admin, demote Admins",
  "team.manage_admins": "Deactivate or reactivate Admin accounts",
  "settings.manage": "Clinic administration and configuration",
}

export const ALL_CAPABILITIES = Object.keys(CAPABILITY_LABELS) as Capability[]

export function capabilitiesForRole(role: ClinicRole): Capability[] {
  return ALL_CAPABILITIES.filter((capability) => hasCapability(role, capability))
}

export interface RoleExplanation {
  title: string
  description: string
  responsibilities: string[]
  restrictions: string[]
}

export const ROLE_EXPLANATIONS: Record<ClinicRole, RoleExplanation> = {
  super_admin: {
    title: "Super Admin",
    description:
      "The clinic's highest-privilege role, responsible for security-sensitive configuration and final administrative decisions.",
    responsibilities: [
      "Everything Admins can do",
      "Assign and remove administrative roles",
      "Manage other Admin accounts",
      "Protect the clinic's Super Admin access",
    ],
    restrictions: [
      "Cannot be demoted or deactivated by Admins",
      "The last active Super Admin cannot be removed",
    ],
  },
  admin: {
    title: "Admin",
    description:
      "A trusted team member responsible for clinic operations and day-to-day staff administration.",
    responsibilities: [
      "Invite staff and review access requests",
      "Manage Staff accounts (activate or deactivate)",
      "Clinic administration and configuration",
    ],
    restrictions: [
      "Cannot promote members to Admin or demote Admins",
      "Cannot manage Super Admin accounts",
    ],
  },
  staff: {
    title: "Staff",
    description:
      "Clinic team members performing authorised day-to-day clinical and operational work.",
    responsibilities: [
      "View and register patients",
      "Manage appointments and record clinical work",
    ],
    restrictions: ["No access to Team & Access administration"],
  },
}
