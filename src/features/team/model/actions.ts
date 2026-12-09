import type { AccessRequestRecord as AccessRequestRow, StaffMemberAction, UserDirectoryRecord as UserDirectoryRow } from "../api/team.ts"
import type { MemberAction } from "@/features/auth"

export type PendingAction =
  | { type: "approve"; request: AccessRequestRow }
  | { type: "reject"; request: AccessRequestRow }
  | { type: "deactivate"; user: UserDirectoryRow }
  | { type: "reactivate"; user: UserDirectoryRow }
  | { type: "promote_to_admin"; user: UserDirectoryRow }
  | { type: "demote_to_staff"; user: UserDirectoryRow }

export const memberActions: Record<StaffMemberAction, MemberAction> = {
  deactivate: "deactivate",
  reactivate: "reactivate",
  promote_to_admin: "promote",
  demote_to_staff: "demote",
}
