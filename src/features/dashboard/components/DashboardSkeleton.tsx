import { Skeleton } from "@/shared/ui/primitives/skeleton"

/** Structure-matched placeholders mirroring the two independent columns. */
export function DashboardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="grid grid-cols-1 items-start gap-4 @lg:grid-cols-[13fr_7fr] @lg:gap-5"
    >
      <div className="flex min-w-0 flex-col gap-4 @lg:gap-5">
        <Skeleton className="h-80 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
      <div className="flex min-w-0 flex-col gap-4 @lg:gap-5">
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    </div>
  )
}
