import { Spinner } from "@/shared/ui/primitives/spinner"
import { useDelayedFlag } from "@/shared/lib/useDelayedFlag"
import { cn } from "@/shared/lib/utils"

/**
 * Contextual loading surface (Experience Polish): spinner + an honest
 * label naming the operation in flight. Display is delayed briefly
 * (useDelayedFlag) so imperceptibly fast operations never flash UI.
 * No fabricated progress, no artificial minimums.
 */
export function LoadingState({
  label,
  variant = "section",
  delayed = true,
  className,
}: {
  label: string
  variant?: "page" | "section" | "inline"
  delayed?: boolean
  className?: string
}) {
  const show = useDelayedFlag(delayed ? 150 : 0)
  const visible = delayed ? show : true

  const shell =
    variant === "page"
      ? "flex min-h-dvh items-center justify-center bg-background p-6"
      : variant === "inline"
        ? "flex items-center gap-2.5"
        : "flex min-h-40 flex-col items-center justify-center gap-3 px-4 py-8 text-center"

  return (
    <div role="status" aria-busy="true" className={cn(shell, className)}>
      {visible ? (
        <>
          <div className="flex items-center gap-3 text-sm font-medium text-muted-foreground">
            <Spinner aria-hidden="true" className="motion-reduce:animate-none" />
            <span>{label}</span>
          </div>
        </>
      ) : null}
    </div>
  )
}
