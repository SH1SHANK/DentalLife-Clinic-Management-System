import { Skeleton } from "@/shared/ui/primitives/skeleton"

/** Structure-matched placeholders for the dashboard sections below the greeting. */
export function DashboardSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4 @lg:gap-5">
      <div className="grid grid-cols-1 items-start gap-4 @lg:grid-cols-12 @lg:gap-5">
        <Skeleton className="h-80 w-full rounded-xl @lg:col-span-8" />
        <Skeleton className="h-64 w-full rounded-xl @lg:col-span-4" />
      </div>
      <div className="grid grid-cols-1 items-start gap-4 @lg:grid-cols-12 @lg:gap-5">
        <Skeleton className="h-56 w-full rounded-xl @lg:col-span-7" />
        <Skeleton className="h-56 w-full rounded-xl @lg:col-span-5" />
      </div>
    </div>
  )
}
