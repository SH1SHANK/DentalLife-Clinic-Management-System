import { useState, type FormEvent } from "react"
import { ShieldCheck } from "lucide-react"
import { isValidEmail } from "@/shared/lib/email"
import { Button } from "@/shared/ui/primitives/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/primitives/dialog"
import { Field, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Textarea } from "@/shared/ui/primitives/textarea"
import { cn } from "@/shared/lib/utils"
import type { ClinicInvitationRole, CreateInvitationParams, InvitationResult } from "../api/invitations.ts"
import { ShareInvitationPanel } from "./ShareInvitationPanel"

const EXPIRY_OPTIONS = [
  { hours: 24, label: "24 hours" },
  { hours: 72, label: "72 hours (recommended)" },
  { hours: 168, label: "7 days" },
] as const

/**
 * Invite-member dialog (Pass II): creates a durable, email-bound
 * invitation, then walks the administrator through sharing the link by
 * email, WhatsApp, native share, or copy. The invitation exists (and can
 * be regenerated/revoked in the Invitations tab) independently of whether
 * the email was actually delivered.
 */
export function InviteMemberDialog({ inviteOpen, inviting, canInviteAdmin, clinicName, onClose, onInvite, onSendEmail, onShared }: {
  inviteOpen: boolean
  inviting: boolean
  canInviteAdmin: boolean
  clinicName: string
  onClose: () => void
  onInvite: (params: CreateInvitationParams) => Promise<InvitationResult | null>
  onSendEmail: (invitationId: string, token: string) => Promise<InvitationResult | null>
  onShared: (invitationId: string) => void
}) {
  const [inviteName, setInviteName] = useState("")
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteDesignation, setInviteDesignation] = useState("")
  const [inviteMessage, setInviteMessage] = useState("")
  const [role, setRole] = useState<ClinicInvitationRole>("staff")
  const [expiryHours, setExpiryHours] = useState<number>(72)
  const [touched, setTouched] = useState(false)
  const [result, setResult] = useState<InvitationResult | null>(null)
  const [sendingEmail, setSendingEmail] = useState(false)

  const nameError = touched && inviteName.trim().length < 2 ? "Enter the member's full name." : null
  const emailError = touched && !isValidEmail(inviteEmail.trim().toLowerCase()) ? "Enter a valid email address." : null
  const trimmedEmail = inviteEmail.trim().toLowerCase()

  const reset = () => {
    setInviteName("")
    setInviteEmail("")
    setInviteDesignation("")
    setInviteMessage("")
    setRole("staff")
    setExpiryHours(72)
    setTouched(false)
    setResult(null)
  }

  const handleClose = () => {
    if (inviting) return
    reset()
    onClose()
  }

  const handleInvite = async (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    const fullName = inviteName.trim()
    if (fullName.length < 2 || !isValidEmail(trimmedEmail)) return
    const created = await onInvite({
      email: trimmedEmail,
      recipientName: fullName,
      designation: inviteDesignation.trim() || undefined,
      role,
      message: inviteMessage.trim() || undefined,
      expiresHours: expiryHours,
    })
    if (created) setResult(created)
  }

  return (
    <Dialog open={inviteOpen} onOpenChange={(open) => { if (!open) handleClose() }}>
      <DialogContent mobileSheet>
        <DialogHeader>
          <DialogTitle>{result ? "Invitation ready" : "Invite member"}</DialogTitle>
          <DialogDescription>
            {result
              ? "Share this link with the new member so they can set up their account."
              : "They'll receive a secure onboarding link to create their account — no separate access request or second approval needed."}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="py-2">
            <ShareInvitationPanel
              result={result}
              recipientName={inviteName.trim() || result.invitation.email}
              clinicName={clinicName}
              sendingEmail={sendingEmail}
              onSendEmail={async (id, token) => {
                setSendingEmail(true)
                const sent = await onSendEmail(id, token)
                setSendingEmail(false)
                if (sent) setResult(sent)
                return sent
              }}
              onShared={onShared}
              onEmailSent={(sent) => setResult(sent)}
            />
            <DialogFooter className="pt-4">
              <Button type="button" variant="primary" className="h-10 w-full pointer-coarse:h-11" onClick={handleClose}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleInvite} noValidate>
            <FieldGroup className="gap-4 py-2">
              <Field data-invalid={nameError ? true : undefined}>
                <FieldLabel htmlFor="inv-name">Full name</FieldLabel>
                <Input
                  id="inv-name"
                  maxLength={120}
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Priya Sharma"
                  disabled={inviting}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? "inv-name-error" : undefined}
                  autoComplete="off"
                />
                {nameError && (
                  <p id="inv-name-error" role="alert" className="text-xs text-danger">
                    {nameError}
                  </p>
                )}
              </Field>
              <Field data-invalid={emailError ? true : undefined}>
                <FieldLabel htmlFor="inv-email">Email</FieldLabel>
                <Input
                  id="inv-email"
                  maxLength={254}
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="staff@clinic.example"
                  disabled={inviting}
                  aria-invalid={emailError ? true : undefined}
                  aria-describedby={emailError ? "inv-email-error" : undefined}
                  autoComplete="off"
                />
                {emailError && (
                  <p id="inv-email-error" role="alert" className="text-xs text-danger">
                    {emailError}
                  </p>
                )}
              </Field>
              <Field>
                <FieldLabel htmlFor="inv-desig">
                  Designation <span className="font-normal text-text-muted">(optional)</span>
                </FieldLabel>
                <Input
                  id="inv-desig"
                  maxLength={100}
                  value={inviteDesignation}
                  onChange={(e) => setInviteDesignation(e.target.value)}
                  placeholder="Receptionist"
                  disabled={inviting}
                  autoComplete="off"
                />
              </Field>

              <Field>
                <FieldLabel>Role</FieldLabel>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Role">
                  {(
                    [
                      { value: "staff", label: "Staff", hint: "Standard clinic access" },
                      { value: "admin", label: "Administrator", hint: "Team & settings access" },
                    ] as const
                  ).map((option) => {
                    const disabled = option.value === "admin" && !canInviteAdmin
                    const selected = role === option.value
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={disabled || inviting}
                        onClick={() => setRole(option.value)}
                        className={cn(
                          "rounded-lg border px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                          selected ? "border-primary bg-primary-soft" : "border-border bg-surface hover:bg-hover-subtle",
                        )}
                      >
                        <span className="block text-sm font-medium text-text">{option.label}</span>
                        <span className="block text-xs text-text-muted">{option.hint}</span>
                      </button>
                    )
                  })}
                </div>
                {!canInviteAdmin ? (
                  <p className="text-xs text-text-muted">Only a Super Admin can invite administrators.</p>
                ) : null}
              </Field>

              <Field>
                <FieldLabel htmlFor="inv-expiry">Link expires after</FieldLabel>
                <select
                  id="inv-expiry"
                  value={expiryHours}
                  disabled={inviting}
                  onChange={(e) => setExpiryHours(Number(e.target.value))}
                  className="h-10 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-text outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 pointer-coarse:h-11"
                >
                  {EXPIRY_OPTIONS.map((option) => (
                    <option key={option.hours} value={option.hours}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>

              <Field>
                <FieldLabel htmlFor="inv-message">
                  Personal message <span className="font-normal text-text-muted">(optional)</span>
                </FieldLabel>
                <Textarea
                  id="inv-message"
                  rows={2}
                  maxLength={500}
                  value={inviteMessage}
                  onChange={(e) => setInviteMessage(e.target.value)}
                  placeholder="Shown on the invitation page"
                  disabled={inviting}
                />
              </Field>
            </FieldGroup>

            <div className="mt-1 flex items-start gap-2.5 rounded-lg border border-border bg-surface-low/60 px-3.5 py-3">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              <p className="text-[13px] leading-relaxed text-text-muted">
                <strong className="text-text">{role === "admin" ? "Role: Administrator." : "Role: Staff."}</strong>{" "}
                The invitation is bound to {trimmedEmail.length > 3 && isValidEmail(trimmedEmail) ? (
                  <>
                    <strong className="text-text">{trimmedEmail}</strong>
                  </>
                ) : (
                  "the email above"
                )}
                {" "}and can be used once. Membership activates only after the recipient verifies that email during setup.
              </p>
            </div>

            <DialogFooter className="pt-4">
              <Button
                type="button"
                variant="outline"
                className="h-10 pointer-coarse:h-11"
                onClick={handleClose}
                disabled={inviting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                className="h-10 pointer-coarse:h-11"
                loading={inviting}
                disabled={inviting}
              >
                {inviting ? "Creating invitation…" : "Create invitation"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
