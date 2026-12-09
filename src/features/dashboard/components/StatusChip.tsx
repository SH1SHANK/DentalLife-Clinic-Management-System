import type { AppointmentStatus } from "@/features/appointments"

export const STATUS_STYLE: Record<
  AppointmentStatus,
  { label: string; bg: string; fg: string }
> = {
  scheduled: {
    label: "Scheduled",
    bg: "var(--status-scheduled-bg)",
    fg: "var(--status-scheduled-fg)",
  },
  completed: {
    label: "Completed",
    bg: "var(--status-completed-bg)",
    fg: "var(--status-completed-fg)",
  },
  cancelled: {
    label: "Cancelled",
    bg: "var(--status-cancelled-bg)",
    fg: "var(--status-cancelled-fg)",
  },
  no_show: {
    label: "No show",
    bg: "var(--status-no-show-bg)",
    fg: "var(--status-no-show-fg)",
  },
}

export function StatusChip({ status }: { status: AppointmentStatus }) {
  const style = STATUS_STYLE[status] ?? STATUS_STYLE.scheduled
  return (
    <span
      className="inline-flex items-center rounded-sm px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em]"
      style={{ backgroundColor: style.bg, color: style.fg }}
    >
      {style.label}
    </span>
  )
}
