import { expect, test } from "vitest"
import { canDeletePatientFile, canManageMember, hasCapability, type Capability, type MemberAction } from "./capabilities"
import type { ClinicRole } from "../api/types"

const roles = ["staff", "admin", "super_admin"] as const

test.each([
  ["staff", [true, false, false, false, false]],
  ["admin", [true, true, true, false, true]],
  ["super_admin", [true, true, true, true, true]],
] as const)("capability matrix for active %s", (role, expected) => {
  const capabilities: Capability[] = [
    "patients.manage", "team.view", "team.manage", "team.manage_roles", "settings.manage",
  ]
  expect(capabilities.map((capability) => hasCapability(role, capability))).toEqual(expected)
})

test("unknown roles and capabilities fail closed", () => {
  expect(hasCapability("toString" as ClinicRole, "team.view")).toBe(false)
  expect(hasCapability(null, "patients.view")).toBe(false)
  expect(hasCapability("super_admin", "ownership.transfer" as Capability)).toBe(false)
})

test("member eligibility enforces target role, ownership, and status", () => {
  const staff = { id: "target", role: "staff", status: "active" } as const
  const inactiveAdmin = { id: "target", role: "admin", status: "deactivated" } as const
  const owner = { id: "target", role: "super_admin", status: "active" } as const
  for (const role of roles) {
    expect(canManageMember(role, "actor", owner, "deactivate")).toBe(false)
    expect(canManageMember(role, "target", staff, "deactivate")).toBe(false)
  }
  expect(canManageMember("admin", "actor", staff, "deactivate")).toBe(true)
  expect(canManageMember("admin", "actor", staff, "reactivate")).toBe(false)
  expect(canManageMember("admin", "actor", staff, "promote")).toBe(false)
  expect(canManageMember("admin", "actor", inactiveAdmin, "reactivate")).toBe(false)
  expect(canManageMember("super_admin", "actor", inactiveAdmin, "reactivate")).toBe(true)
  expect(canManageMember("super_admin", "actor", staff, "promote")).toBe(true)
  expect(canManageMember("super_admin", "actor", inactiveAdmin, "demote")).toBe(true)
  expect(canManageMember("super_admin", "actor", staff, "invalid" as MemberAction)).toBe(false)
})

test("clinical file deletion follows staged ownership and admin restrictions", () => {
  const staged = { upload_status: "reserved", uploaded_by: "actor" } as const
  const finalized = { upload_status: "finalized", uploaded_by: "actor" } as const
  expect(canDeletePatientFile("staff", "actor", staged)).toBe(true)
  expect(canDeletePatientFile("staff", "other", staged)).toBe(false)
  expect(canDeletePatientFile("admin", "other", staged)).toBe(false)
  expect(canDeletePatientFile("staff", "actor", finalized)).toBe(false)
  expect(canDeletePatientFile("admin", "other", finalized)).toBe(true)
  expect(canDeletePatientFile("super_admin", "other", { upload_status: "finalized", uploaded_by: "other" } as const)).toBe(true)
  expect(canDeletePatientFile(null, null, staged)).toBe(false)
})
