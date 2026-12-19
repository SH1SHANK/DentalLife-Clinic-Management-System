import { cn } from "@/shared/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      // Purely decorative placeholder: hidden from assistive tech by
      // default so every consumer is accessible without relying on an
      // aria-hidden wrapper (consumers may still override via props).
      aria-hidden="true"
      className={cn("skeleton-shimmer rounded-md shadow-(--shadow-elev-recessed)", className)}
      {...props}
    />
  )
}

export { Skeleton }
