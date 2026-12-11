import { getStatusMeta } from "@/features/appointments"

export function StatusChip({ status }: { status: string }) {
  const style = getStatusMeta(status as any)
  return (
    <span
      className="inline-flex items-center rounded-sm px-1.5 py-0.5 text-kicker font-semibold uppercase tracking-[0.08em]"
      style={{ backgroundColor: style.bg, color: style.fg }}
    >
      {style.label}
    </span>
  )
}
