import { cn } from "@/shared/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("bg-surface-low animate-pulse motion-reduce:animate-none rounded-md shadow-(--shadow-elev-recessed)", className)}
      {...props}
    />
  )
}

export { Skeleton }
