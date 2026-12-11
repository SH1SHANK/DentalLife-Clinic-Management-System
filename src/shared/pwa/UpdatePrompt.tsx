import * as React from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { applyPwaUpdate, subscribePwa, type PwaState } from "./register"

/**
 * Controlled update prompt (Phase 11.6): appears only when a new version is
 * waiting. Reload is blocked (with an explanation) while unsaved clinical
 * work exists (`body[data-clinical-dirty]` set by the patient form), so an
 * update can never interrupt an in-progress record. Dismissal lasts for the
 * session; the waiting worker activates on the next natural visit if the
 * user never reloads.
 */
export function UpdatePrompt() {
  const [state, setState] = React.useState<PwaState>({
    needRefresh: false,
    offlineReady: false,
  })
  const [dismissed, setDismissed] = React.useState(false)
  const [dirty, setDirty] = React.useState(false)

  React.useEffect(() => subscribePwa(setState), [])
  React.useEffect(() => {
    const check = () =>
      setDirty(document.body.dataset.clinicalDirty === "true")
    check()
    const observer = new MutationObserver(check)
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-clinical-dirty"],
    })
    return () => observer.disconnect()
  }, [])

  if (!state.needRefresh || dismissed) return null

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-sm rounded-lg border border-(--shell-border) bg-card p-4 shadow-(--shell-menu-shadow) min-[42rem]:bottom-6 min-[42rem]:left-auto min-[42rem]:right-6 min-[42rem]:mx-0"
    >
      <div className="flex items-start gap-3">
        <RefreshCw aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">A new version of DentalLife is ready</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {dirty
              ? "Finish or discard your current changes first — the update will wait here."
              : "Reload to use the latest version. Your saved work is unaffected."}
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              loading={dirty}
              disabled={dirty}
              onClick={() => void applyPwaUpdate()}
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
