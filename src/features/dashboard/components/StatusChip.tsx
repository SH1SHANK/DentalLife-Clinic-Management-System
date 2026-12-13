import { getStatusMeta } from "@/features/appointments"
import { Badge, type badgeVariants } from "@/shared/ui/primitives/badge"
import type { VariantProps } from "class-variance-authority"

type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>

const STATUS_VARIANTS: Record<string, BadgeVariant> = {
  scheduled: "scheduled",
  checked_in: "checked-in",
  in_chair: "in-chair",
  completed: "completed",
  pending: "pending",
  follow_up_due: "follow-up-due",
  cancelled: "cancelled",
  no_show: "no-show",
}

export function StatusChip({ status }: { status: string }) {
  const meta = getStatusMeta(status as Parameters<typeof getStatusMeta>[0])
  const variant = STATUS_VARIANTS[status] ?? "neutral"
  return (
    <Badge variant={variant} dot>
      {meta.label}
    </Badge>
  )
}
