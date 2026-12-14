import * as React from "react"
import { Compass, Lightbulb, ShieldCheck, Sparkles, Zap } from "lucide-react"
import {
  selectDentalifeMessage,
  type DentalifeMessage,
  type MessageCategory,
  type MessageSurface,
} from "@/shared/lib/messages"
import { cn } from "@/shared/lib/utils"

const CATEGORY_ICONS: Record<MessageCategory, React.ReactNode> = {
  "feature-discovery": <Lightbulb aria-hidden="true" className="size-4" />,
  productivity: <Zap aria-hidden="true" className="size-4" />,
  security: <ShieldCheck aria-hidden="true" className="size-4" />,
  workflow: <Compass aria-hidden="true" className="size-4" />,
  personality: <Sparkles aria-hidden="true" className="size-4" />,
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  )
  React.useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const onChange = () => setReduced(query.matches)
    query.addEventListener("change", onChange)
    return () => query.removeEventListener("change", onChange)
  }, [])
  return reduced
}

interface ContextualTipProps {
  surface: MessageSurface
  permission?: string
  /** Rotation interval; rotation pauses while hidden, hovered, or focused-within. */
  intervalMs?: number
  paused?: boolean
  className?: string
}

/**
 * Rotating contextual tip from the local DentalifeMessage catalogue.
 * Selects on mount, crossfades on rotation (instant swap under
 * reduced-motion), pauses while the document is hidden or the tip is
 * hovered/focused, and cleans up its timer on unmount. Deliberately NOT
 * a live region: screen readers are not spammed with rotating copy, and
 * the reserved min-height prevents layout shift between messages.
 */
export function ContextualTip({ surface, permission, intervalMs = 12_000, paused = false, className }: ContextualTipProps) {
  const reducedMotion = usePrefersReducedMotion()
  const [hovered, setHovered] = React.useState(false)
  const [focused, setFocused] = React.useState(false)
  const lastIdRef = React.useRef<string | null>(null)
  const [current, setCurrent] = React.useState<DentalifeMessage | null>(() => {
    const picked = selectDentalifeMessage({ surface, permission })
    lastIdRef.current = picked?.id ?? null
    return picked
  })

  const pausedNow = paused || hovered || focused

  React.useEffect(() => {
    if (pausedNow) return
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return
      const next = selectDentalifeMessage({
        surface,
        permission,
        excludeIds: lastIdRef.current ? [lastIdRef.current] : [],
      })
      if (next) {
        lastIdRef.current = next.id
        setCurrent(next)
      }
    }, intervalMs)
    return () => clearInterval(timer)
  }, [surface, permission, intervalMs, pausedNow])

  if (!current) return null

  return (
    <div
      className={cn("flex min-h-[4.25rem] items-start gap-2.5", className)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        {CATEGORY_ICONS[current.category]}
      </span>
      <div
        key={current.id}
        className={cn(
          "min-w-0 animate-in fade-in slide-in-from-bottom-1 duration-500",
          reducedMotion && "animate-none",
        )}
      >
        <p className="text-[11px] font-semibold tracking-wide text-text-muted uppercase">{current.label}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-text-muted">{current.text}</p>
      </div>
    </div>
  )
}

/** Public-safe discovery tip for authentication surfaces (no permission context). */
export function AuthDiscoveryMessage({ className }: { className?: string }) {
  return <ContextualTip surface="auth" className={className} />
}
