import * as React from "react"
import { Pencil, Plus, ScanFace, Trash2 } from "lucide-react"
import {
  deletePasskey,
  isPasskeySupported,
  listPasskeys,
  renamePasskey,
  usePasskeyRegistration,
  type PasskeyRecord,
} from "@/features/auth"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { ConfirmDialog } from "@/shared/ui/composites"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Button } from "@/shared/ui/primitives/button"
import { Input } from "@/shared/ui/primitives/input"
import { formatKolkataDateTime as formatKolkataDate } from "@/shared/lib/date"
import { isSupabaseConfigured } from "@/shared/config/env"

const REGISTRATION_FAILURE_MESSAGES: Partial<Record<string, string>> = {
  already_exists: "This device passkey is already registered to your account.",
  too_many: "You have reached the maximum number of passkeys for your account.",
  expired: "The passkey prompt timed out. Please try again.",
  disabled: "Passkey sign-in is not enabled on the authentication server.",
  not_found: "No matching passkey was found for this account.",
}

export function PasskeysManager({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const supported = isPasskeySupported()
  const [passkeys, setPasskeys] = React.useState<PasskeyRecord[]>([])
  const [loading, setLoading] = React.useState(supported)
  const [error, setError] = React.useState<string | null>(null)
  const registration = usePasskeyRegistration("settings")
  const registering = registration.phase !== "idle"
  const managementOpenedRef = React.useRef(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editingName, setEditingName] = React.useState("")
  const [savingName, setSavingName] = React.useState(false)
  const [deleteTarget, setDeleteTarget] = React.useState<PasskeyRecord | null>(null)

  const refresh = React.useCallback(async () => {
    if (!supported || !isSupabaseConfigured) return
    setLoading(true)
    setError(null)
    try {
      const items = await listPasskeys()
      setPasskeys(items)
      onCountChange?.(items.length)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load passkeys.")
    } finally {
      setLoading(false)
    }
  }, [supported, onCountChange])

  // Mount-only load of the externally-owned passkey list.
  React.useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  React.useEffect(() => {
    if (managementOpenedRef.current) return
    managementOpenedRef.current = true
    reportTelemetryEvent("passkey_management_opened", { surface: "settings" })
  }, [])

  const handleRegister = async () => {
    setError(null)
    const outcome = await registration.register()
    if (outcome.kind === "success") {
      notifySuccess("Passkey added to your account.")
      await refresh()
      return
    }
    if (outcome.kind === "cancelled") return
    if (outcome.kind === "failed" && outcome.errorClass === "in_progress") return
    if (outcome.kind === "unsupported") {
      setError("Passkeys are not supported in this browser.")
      return
    }
    setError(
      REGISTRATION_FAILURE_MESSAGES[outcome.errorClass] ??
        "Could not add a passkey. Please try again.",
    )
  }

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingId || savingName) return
    setSavingName(true)
    try {
      const res = await renamePasskey(editingId, editingName)
      if (!res.ok) {
        notifyError(res.message)
        return
      }
      notifySuccess("Passkey renamed.")
      setEditingId(null)
      await refresh()
    } finally {
      setSavingName(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    const res = await deletePasskey(target.id)
    setDeleteTarget(null)
    if (!res.ok) {
      notifyError(res.message)
      return
    }
    // Bucket from the refreshed server list, not pre-delete state.
    await refresh()
    let remainingCount = passkeys.length - 1
    try {
      remainingCount = (await listPasskeys()).length
    } catch {
      // Refresh already surfaced any load error; keep the estimate.
    }
    reportTelemetryEvent("passkey_removed", {
      remaining_bucket: remainingCount === 0 ? "none" : "one_plus",
    })
    notifySuccess("Passkey removed.")
  }

  if (!supported) {
    return (
      <p className="text-sm leading-relaxed text-text-muted">
        Passkeys aren&apos;t supported by this browser. Sign in with your fingerprint, face
        recognition, device PIN or security key using a supported browser.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-text-muted">
        Sign in using your fingerprint, face recognition, device PIN or security key — no password
        to type. A passkey may be kept by your device or credential manager and sync across your
        own devices.
      </p>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <p className="py-2 text-sm text-text-muted">Loading passkeys…</p>
      ) : passkeys.length === 0 ? (
        <p className="text-sm text-text-muted">
          No passkeys registered yet. Add one for faster, password-free sign-in on this device.
        </p>
      ) : (
        <ul className="divide-y divide-border-subtle">
          {passkeys.map((pk) => (
            <li key={pk.id} className="flex items-center gap-3.5 py-3 first:pt-1 last:pb-1">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success-text"
              >
                <ScanFace className="size-[18px]" />
              </span>
              {editingId === pk.id ? (
                <form onSubmit={(e) => void handleRename(e)} className="flex min-w-0 flex-1 items-center gap-2">
                  <Input
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    placeholder="Passkey name"
                    maxLength={120}
                    autoFocus
                    aria-label="Passkey name"
                    className="h-9 max-w-xs"
                  />
                  <Button type="submit" size="sm" disabled={savingName}>
                    {savingName ? "Saving…" : "Save"}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" disabled={savingName} onClick={() => setEditingId(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">{pk.friendly_name || "Passkey"}</p>
                    <p className="text-xs text-text-muted">
                      Added {formatKolkataDate(pk.created_at)}
                      {pk.last_used_at ? ` · Last used ${formatKolkataDate(pk.last_used_at)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-text-muted"
                      onClick={() => {
                        setEditingId(pk.id)
                        setEditingName(pk.friendly_name ?? "")
                      }}
                    >
                      <Pencil aria-hidden="true" />
                      Rename
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-danger hover:text-danger"
                      onClick={() => setDeleteTarget(pk)}
                    >
                      <Trash2 aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <div>
        <Button type="button" variant="outline" loading={registering} onClick={() => void handleRegister()}>
          {!registering && <Plus aria-hidden="true" />}
          {registration.phase === "verifying"
            ? "Verifying passkey…"
            : registering
              ? "Follow browser prompt…"
              : "Add a passkey"}
        </Button>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title="Remove passkey?"
        description={`Remove "${deleteTarget?.friendly_name || "Passkey"}" from your account? You will no longer be able to sign in with this passkey.${passkeys.length === 1 ? " This is your only passkey. Make sure you can still sign in another way before removing it." : ""}`}
        cancelLabel="Keep passkey"
        confirmLabel="Remove"
        tone="danger"
        onConfirm={() => void handleDelete()}
      />
    </div>
  )
}
