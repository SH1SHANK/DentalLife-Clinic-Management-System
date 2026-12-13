import * as React from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import {
  requestUpdateReadiness,
  useCriticalOperationState,
} from "@/shared/lib/critical-operations"
import { applyPwaUpdate, subscribePwa, type PwaState } from "./register"

/**
 * Controlled update prompt (Phase 11.6, hardened 11.7): appears only when a
 * new version is waiting. Reload is blocked while the centralized
 * critical-operation registry reports work in this tab (unsaved forms,
 * pending clinical mutations, uploads, uncertain outcomes) or in any other
 * open tab/instance. Clicking Reload re-checks readiness across tabs; a
 * known peer that does not answer counts as NOT safe.
 */
export function UpdatePrompt() {
  const [state, setState] = React.useState<PwaState>({
    needRefresh: false,
    offlineReady: false,
  })
  const [dismissed, setDismissed] = React.useState(false)
  const [checking, setChecking] = React.useState(false)
  const [blockedReason, setBlockedReason] = React.useState<string | null>(null)
  const critical = useCriticalOperationState()

  React.useEffect(() => subscribePwa(setState), [])

  const locallyBusy = critical.localCount > 0
  const peerBusy = critical.peerCount > 0
  const busy = locallyBusy || peerBusy

  if (!state.needRefresh || dismissed) return null

  const handleReload = async () => {
    setChecking(true)
    setBlockedReason(null)
    try {
      const readiness = await requestUpdateReadiness()
      if (readiness.safe) {
        await applyPwaUpdate()
      } else {
        setBlockedReason(
          readiness.localCount > 0
            ? "Finish or discard your current changes first — the update will wait here."
            : "Another open window has work in progress (or is not responding). Close or finish it there first — the update will wait here.",
        )
      }
    } finally {
      setChecking(false)
    }
  }

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[var(--z-update)] mx-auto max-w-sm rounded-lg border border-(--shell-border) bg-card p-4 shadow-(--shadow-elev-6) min-[42rem]:bottom-6 min-[42rem]:left-auto min-[42rem]:right-6 min-[42rem]:mx-0"
    >
      <div className="flex items-start gap-3">
        <RefreshCw aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">A new version of DentalLife is ready</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {busy || blockedReason
              ? (blockedReason ??
                "There's work in progress in this or another window. The update will wait here until it is finished or saved.")
              : "Reload to use the latest version. Your saved work is unaffected."}
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              loading={checking}
              disabled={checking}
              onClick={() => void handleReload()}
            >
              Reload
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>
              Later
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
