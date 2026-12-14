import * as React from "react"
import { Eye, EyeOff } from "lucide-react"
import { changeUserPassword, PasswordStrengthMeter, requestEmailChange } from "@/features/auth"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { Field, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Kbd } from "@/shared/ui/primitives/kbd"
import { cn } from "@/shared/lib/utils"
import { preloadPasswordStrength } from "@/shared/lib/password-strength"

function FieldErrorText({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="text-xs leading-relaxed text-danger">
      {children}
    </p>
  )
}

function PasswordField({
  id,
  label,
  autoComplete,
  value,
  onChange,
  disabled,
  error,
  hint,
}: {
  id: string
  label: string
  autoComplete: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  error?: string | null
  hint?: string
}) {
  const [visible, setVisible] = React.useState(false)
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={[error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined}
          className="pr-11"
        />
        <button
          type="button"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          disabled={disabled}
          onClick={() => setVisible((current) => !current)}
          className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-hover-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
        >
          {visible ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
        </button>
      </div>
      {hint && !error && (
        <p id={hintId} className="text-xs leading-relaxed text-text-muted">
          {hint}
        </p>
      )}
      {error && <FieldErrorText id={errorId}>{error}</FieldErrorText>}
    </Field>
  )
}

/**
 * Password change with reauthentication, shown only on demand from the
 * Security section (never a permanent form). Inline validation only.
 */
export function ChangePasswordDialog({
  open,
  onOpenChange,
  email,
  onChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  email: string
  onChanged: () => void
}) {
  const [currentPassword, setCurrentPassword] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [touched, setTouched] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (open) preloadPasswordStrength()
  }, [open])

  const reset = React.useCallback(() => {
    setCurrentPassword("")
    setNewPassword("")
    setConfirmPassword("")
    setTouched(false)
    setSaving(false)
    setFormError(null)
  }, [])

  const handleOpenChange = (next: boolean) => {
    if (!next) reset()
    onOpenChange(next)
  }

  const currentError = touched && !currentPassword ? "Enter your current password." : null
  const newError = touched
    ? newPassword.length < 8
      ? "Use at least 8 characters."
      : newPassword === currentPassword && currentPassword
        ? "Your new password must be different from the current one."
        : null
    : null
  const confirmError =
    touched && confirmPassword && newPassword !== confirmPassword
      ? "Passwords do not match."
      : touched && !confirmPassword && newPassword
        ? "Confirm your new password."
        : null

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    setTouched(true)
    if (!currentPassword || newPassword.length < 8 || newPassword !== confirmPassword || newPassword === currentPassword) {
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const res = await changeUserPassword(email, currentPassword, newPassword)
      if (!res.ok) {
        setFormError(res.message)
        return
      }
      handleOpenChange(false)
      onChanged()
    } catch {
      setFormError("Could not update your password. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent mobileSheet>
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>
            Confirm your current password, then choose a new one for {email}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
          <PasswordField
            id="prof-dialog-cur-pwd"
            label="Current password"
            autoComplete="current-password"
            value={currentPassword}
            disabled={saving}
            error={currentError}
            onChange={setCurrentPassword}
          />
          <PasswordField
            id="prof-dialog-new-pwd"
            label="New password"
            autoComplete="new-password"
            value={newPassword}
            disabled={saving}
            error={newError}
            hint="At least 8 characters. A long phrase you can remember works well."
            onChange={setNewPassword}
          />
          <PasswordStrengthMeter
            password={newPassword}
            userInputs={[email]}
            requirements={[
              { id: "length", label: "At least 8 characters", satisfied: newPassword.length >= 8, enforced: true },
              { id: "match", label: "Passwords match", satisfied: newPassword.length > 0 && newPassword === confirmPassword, enforced: true },
              { id: "different", label: "Different from current password", satisfied: newPassword.length > 0 && newPassword !== currentPassword, enforced: true },
            ]}
          />
          <PasswordField
            id="prof-dialog-conf-pwd"
            label="Confirm new password"
            autoComplete="new-password"
            value={confirmPassword}
            disabled={saving}
            error={confirmError}
            onChange={setConfirmPassword}
          />
          {formError && (
            <p role="alert" className="rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger-text">
              {formError}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Updating…" : "Update password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Email change: verification link to the new address; current stays active until confirmed. */
export function ChangeEmailDialog({
  open,
  onOpenChange,
  currentEmail,
  onRequested,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentEmail: string
  onRequested: () => void
}) {
  const [newEmail, setNewEmail] = React.useState("")
  const [touched, setTouched] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)

  const reset = React.useCallback(() => {
    setNewEmail("")
    setTouched(false)
    setSaving(false)
    setFormError(null)
  }, [])

  const handleOpenChange = (next: boolean) => {
    if (!next) reset()
    onOpenChange(next)
  }

  const trimmed = newEmail.trim().toLowerCase()
  const emailError = touched
    ? !trimmed
      ? "Enter the new email address."
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
        ? "Enter a valid email address."
        : trimmed === currentEmail.toLowerCase()
          ? "This is already your current email address."
          : null
    : null

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    setTouched(true)
    if (emailError || !trimmed) return
    setSaving(true)
    setFormError(null)
    try {
      await requestEmailChange(trimmed)
      handleOpenChange(false)
      onRequested()
    } catch {
      setFormError("Could not start the email change. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent mobileSheet>
        <DialogHeader>
          <DialogTitle>Change email address</DialogTitle>
          <DialogDescription>
            Current email: <span className="font-medium text-text">{currentEmail}</span>
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="prof-dialog-new-email">New email address</FieldLabel>
            <Input
              id="prof-dialog-new-email"
              type="email"
              autoComplete="email"
              value={newEmail}
              disabled={saving}
              onChange={(event) => setNewEmail(event.target.value)}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "prof-dialog-new-email-error" : "prof-dialog-new-email-hint"}
              placeholder="you@clinic.example"
            />
            {!emailError && (
              <p id="prof-dialog-new-email-hint" className="text-xs leading-relaxed text-text-muted">
                We&apos;ll send a confirmation link to the new address. Your current email stays
                active until you confirm the change from that link.
              </p>
            )}
            {emailError && <FieldErrorText id="prof-dialog-new-email-error">{emailError}</FieldErrorText>}
          </Field>
          {formError && (
            <p role="alert" className="rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger-text">
              {formError}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Sending…" : "Send confirmation link"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ShortcutRow({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span className="text-sm text-text">{label}</span>
      <span className="flex shrink-0 items-center gap-1">
        {keys.map((key, index) => (
          <React.Fragment key={`${key}-${index}`}>
            {index > 0 && <span className="text-xs text-text-muted">+</span>}
            <Kbd>{key}</Kbd>
          </React.Fragment>
        ))}
      </span>
    </div>
  )
}

/** Documents only shortcuts that are actually implemented in the app. */
export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const isMac = React.useMemo(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent),
    [],
  )
  const modifier = isMac ? "⌘" : "Ctrl"
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent mobileSheet>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Shortcuts work across DentalLife unless you&apos;re typing in a field.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col divide-y divide-border-subtle">
          <div>
            <h3 className="pt-1 pb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">Search &amp; navigation</h3>
            <ShortcutRow keys={[modifier, "K"]} label="Search patients & commands" />
            <ShortcutRow keys={[modifier, "\\"]} label="Show or hide the sidebar" />
            <ShortcutRow keys={["/"]} label="Focus patient search (Patients page)" />
          </div>
          <div>
            <h3 className="pt-3 pb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">Calendar</h3>
            <ShortcutRow keys={["←"]} label="Previous period" />
            <ShortcutRow keys={["→"]} label="Next period" />
            <ShortcutRow keys={["T"]} label="Go to today" />
            <ShortcutRow keys={["D"]} label="Day view" />
            <ShortcutRow keys={["W"]} label="Week view" />
            <ShortcutRow keys={["M"]} label="Month view" />
            <ShortcutRow keys={["A"]} label="Agenda view" />
          </div>
          <div>
            <h3 className="pt-3 pb-1 text-xs font-semibold tracking-wide text-text-muted uppercase">Dialogs</h3>
            <ShortcutRow keys={["Esc"]} label="Close dialog or preview" />
          </div>
        </div>
        <p className={cn("text-xs leading-relaxed text-text-muted")}>
          Calendar single-key shortcuts are disabled while typing or while a dialog is open.
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
