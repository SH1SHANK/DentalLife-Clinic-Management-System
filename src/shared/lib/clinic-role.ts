export type ClinicRole = "super_admin" | "admin" | "staff"

export function formatRoleLabel(role: ClinicRole): string {
  if (role === "super_admin") return "Super Admin"
  if (role === "admin") return "Admin"
  return "Staff"
}
