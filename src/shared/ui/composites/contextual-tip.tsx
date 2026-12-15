import * as React from "react"
import { Compass, Lightbulb, ShieldCheck, Sparkles, X, Zap } from "lucide-react"
import {
  selectDentalifeMessage,
  type DentalifeMessage,
  type MessageCategory,
  type MessageSurface,
} from "@/shared/lib/messages"
import {
  getFeatureFlagServerSnapshot,
  getFeatureFlagSnapshot,
  subscribeFeatureFlags,
} from "@/shared/lib/telemetry-emit"
import { cn } from "@/shared/lib/utils"

const CATEGORY_ICONS: Record<MessageCategory, React.ReactNode> = {
  "feature-discovery": <Lightbulb aria-hidden="true" className="size-4" />,
  productivity: <Zap aria-hidden="true" className="size-4" />,
  security: <ShieldCheck aria-hidden="true" className="size-4" />,
  workflow: <Compass aria-hidden="true" className="size-4" />,
  personality: <Sparkles aria-hidden="true" className="size-4" />,
}

/**
 * Dismissal keys: legacy unscoped `...:<id>` (honoured for anonymous /
 * pre-auth surfaces only) and user-scoped `...:<scope>:<id>` when a host
 * passes `dismissScopeId` (the signed-in user id), so one user's
 * dismissals on a shared device never suppress another user's tips.
 */
const DISMISSED_TIP_KEY_PREFIX = "dentallife.contextual-tip-dismissed:"

function dismissedTipKey(scopeId: string | undefined, id: string): string {
  return scopeId
    ? `${DISMISSED_TIP_KEY_PREFIX}${scopeId}:${id}`
    : `${DISMISSED_TIP_KEY_PREFIX}${id}`
}

function readDismissedTipIds(scopeId?: string): ReadonlySet<string> {
  try {
    const ids = new Set<string>()
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (!key?.startsWith(DISMISSED_TIP_KEY_PREFIX)) continue
      const rest = key.slice(DISMISSED_TIP_KEY_PREFIX.length)
      if (scopeId) {
        const scopePrefix = `${scopeId}:`
        if (rest.startsWith(scopePrefix)) ids.add(rest.slice(scopePrefix.length))
      } else if (!rest.includes(":")) {
        // Anonymous scope: legacy unscoped keys only (message ids carry
        // no colon; a colon means the key belongs to a named scope).
        ids.add(rest)
      }
    }
    return ids
  } catch {
    // Storage unavailable (private mode): dismissals last for this mount only.
    return new Set()
  }
}

/**
 * Pick a tip that is neither dismissed nor excluded. The catalogue falls
 * back to its full pool when every eligible id is excluded, so a pick
 * that lands on an excluded id means nothing undismissed remains.
 */
function selectVisibleTip(
  surface: MessageSurface,
  permission: string | undefined,
  dismissedIds: ReadonlySet<string>,
  excludeIds: readonly string[] = [],
): DentalifeMessage | null {
  const excluded = new Set([...dismissedIds, ...excludeIds])
  const next = selectDentalifeMessage({ surface, permission, excludeIds: [...excluded] })
  return next && !excluded.has(next.id) ? next : null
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
  /**
   * Owner of dismissal state (hosts pass the signed-in user id). When
   * provided, dismissals persist per scope; omitted = anonymous scope
   * (legacy unscoped keys). Changing scope re-reads that scope's set.
   */
  dismissScopeId?: string
  /** Rotation interval; rotation pauses while hidden, hovered, or focused-within. */
  intervalMs?: number
  paused?: boolean
  className?: string
}

/**
 * Rotating contextual tip from the local DentalifeMessage catalogue.
 * Selects on mount, crossfades on rotation (instant swap under
 * reduced-motion), pauses while the document is hidden or the tip is
 * hovered/focused, and cleans up its timer on unmount. Dismissing a tip
 * persists that message id in localStorage (scoped by `dismissScopeId`
 * when provided) and rotation skips it.
 * Deliberately NOT a live region: screen readers are not spammed with
 * rotating copy, and the reserved min-height prevents layout shift
 * between messages.
 */
export function ContextualTip({ surface, permission, dismissScopeId, intervalMs = 12_000, paused = false, className }: ContextualTipProps) {
  const reducedMotion = usePrefersReducedMotion()
  // Phase 5 kill switch (`guided-discovery-tips`, binary 100%/0%):
  // explicit false hides every tip without a redeploy; unknown or
  // unloaded keeps the status quo (tips on) so a PostHog outage
  // never changes the workspace on its own.
  const featureFlags = React.useSyncExternalStore(
    subscribeFeatureFlags,
    getFeatureFlagSnapshot,
    getFeatureFlagServerSnapshot,
  )
  const tipsEnabled = featureFlags["guided-discovery-tips"] !== false
  const [hovered, setHovered] = React.useState(false)
  const [focused, setFocused] = React.useState(false)
  const [dismissedIds, setDismissedIds] = React.useState<ReadonlySet<string>>(() =>
    readDismissedTipIds(dismissScopeId),
  )
  const [current, setCurrent] = React.useState<DentalifeMessage | null>(() =>
    selectVisibleTip(surface, permission, dismissedIds),
  )

  // Scope changed mid-mount (sign-in/out, account switch): swap to the
  // new scope's dismissal set and re-pick from it before commit.
  const [scopeSnapshot, setScopeSnapshot] = React.useState(dismissScopeId)
  if (dismissScopeId !== scopeSnapshot) {
    setScopeSnapshot(dismissScopeId)
    const nextDismissedIds = readDismissedTipIds(dismissScopeId)
    setDismissedIds(nextDismissedIds)
    setCurrent(selectVisibleTip(surface, permission, nextDismissedIds))
  }

  const pausedNow = paused || hovered || focused
  const currentId = current?.id ?? null

  React.useEffect(() => {
    if (pausedNow) return
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return
      const next = selectVisibleTip(surface, permission, dismissedIds, currentId ? [currentId] : [])
      if (next) setCurrent(next)
    }, intervalMs)
    return () => clearInterval(timer)
  }, [surface, permission, intervalMs, pausedNow, currentId, dismissedIds])

  function handleDismiss() {
    if (!current) return
    try {
      window.localStorage.setItem(dismissedTipKey(dismissScopeId, current.id), "1")
    } catch {
      // Storage unavailable: the in-memory dismissal below still applies.
    }
    const nextDismissedIds = new Set(dismissedIds).add(current.id)
    setDismissedIds(nextDismissedIds)
    setCurrent(selectVisibleTip(surface, permission, nextDismissedIds))
  }

  if (!current || !tipsEnabled) return null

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
      <button
        type="button"
        aria-label="Dismiss tip"
        onClick={handleDismiss}
        className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-md text-text-muted transition-[background-color,color] duration-[var(--motion-hover)] ease-[var(--ease-out)] hover:bg-hover-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  )
}

/** Public-safe discovery tip for authentication surfaces (no permission context). */
export function AuthDiscoveryMessage({ className }: { className?: string }) {
  return <ContextualTip surface="auth" className={className} />
}
