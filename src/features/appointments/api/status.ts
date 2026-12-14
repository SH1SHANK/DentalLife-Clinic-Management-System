import type { AppointmentStatus } from "./appointments"

export interface AppointmentStatusMeta {
  label: string
  bg: string
  fg: string
  dot: string
  tone: string
}

export const APPOINTMENT_STATUS: Record<AppointmentStatus, AppointmentStatusMeta> =
  {
    scheduled: {
      label: "Scheduled",
      bg: "var(--status-scheduled-bg)",
      fg: "var(--status-scheduled-fg)",
      dot: "bg-[var(--status-scheduled-fg)]",
      tone:
        "bg-[var(--status-scheduled-bg)] text-[var(--status-scheduled-fg)] ring-black/5",
    },
    completed: {
      label: "Completed",
      bg: "var(--status-completed-bg)",
      fg: "var(--status-completed-fg)",
      dot: "bg-[var(--status-completed-fg)]",
      tone:
        "bg-[var(--status-completed-bg)] text-[var(--status-completed-fg)] ring-black/5",
    },
    cancelled: {
      label: "Cancelled",
      bg: "var(--status-cancelled-bg)",
      fg: "var(--status-cancelled-fg)",
      dot: "bg-[var(--status-cancelled-fg)]",
      tone:
        "bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled-fg)] ring-black/5",
    },
    no_show: {
      label: "No show",
      bg: "var(--status-no-show-bg)",
      fg: "var(--status-no-show-fg)",
      dot: "bg-[var(--status-no-show-fg)]",
      tone:
        "bg-[var(--status-no-show-bg)] text-[var(--status-no-show-fg)] ring-black/5",
    },
  }

export const APPOINTMENT_STATUS_ORDER: AppointmentStatus[] = [
  "scheduled",
  "completed",
  "cancelled",
  "no_show",
]

export function getStatusMeta(status: AppointmentStatus): AppointmentStatusMeta {
  const meta = APPOINTMENT_STATUS[status]
  if (!meta) {
    throw new Error(`Unknown appointment status: ${status}`)
  }
  return meta
}

/**
 * Single derived-classification helper shared by calendar presentation:
 * a scheduled appointment whose end has passed is past due. This never
 * mutates the persisted status — it is purely a display/filter concept.
 */
export function isPastDueAppointment(
  appointment: { status: AppointmentStatus; end_at: string },
  nowMs: number = Date.now(),
): boolean {
  return (
    appointment.status === "scheduled" &&
    new Date(appointment.end_at).getTime() <= nowMs
  )
}
