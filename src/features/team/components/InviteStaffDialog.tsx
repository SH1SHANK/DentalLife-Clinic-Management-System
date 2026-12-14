import { useState, type FormEvent } from "react"
import { ShieldCheck } from "lucide-react"
import { isValidEmail } from "@/shared/lib/email"
import { Button } from "@/shared/ui/primitives/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/primitives/dialog"
import { Field, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"

export function InviteStaffDialog({ inviteOpen, inviting, onClose, onInvite }: {
  inviteOpen: boolean
  inviting: boolean
  onClose: () => void
  onInvite: (params: { fullName: string; email: string; designation?: string }) => Promise<boolean>
}) {
  const [inviteName, setInviteName] = useState("")
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteDesignation, setInviteDesignation] = useState("")
  const [touched, setTouched] = useState(false)

  const nameError = touched && inviteName.trim().length < 2 ? "Enter the staff member's full name." : null
  const emailError = touched && !isValidEmail(inviteEmail.trim().toLowerCase()) ? "Enter a valid email address." : null
  const trimmedEmail = inviteEmail.trim().toLowerCase()

  const handleInviteStaff = async (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    const fullName = inviteName.trim()
    const email = trimmedEmail
    if (fullName.length < 2 || !isValidEmail(email)) return
    if (await onInvite({ fullName, email, designation: inviteDesignation })) {
      setInviteName("")
      setInviteEmail("")
      setInviteDesignation("")
      setTouched(false)
      onClose()
    }
  }

  const handleClose = () => {
    if (inviting) return
    setTouched(false)
    onClose()
  }

  return (
    <Dialog open={inviteOpen} onOpenChange={(open) => { if (!open) handleClose() }}>
      <DialogContent mobileSheet>
        <DialogHeader>
          <DialogTitle>Invite staff member</DialogTitle>
          <DialogDescription>
            They&apos;ll receive an invitation email to set up their DentalLife account.
            If an account already exists for this email, staff access is granted right away instead.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleInviteStaff} noValidate>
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
          </FieldGroup>

          <div className="mt-1 flex items-start gap-2.5 rounded-lg border border-border bg-surface-low/60 px-3.5 py-3">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <p className="text-[13px] leading-relaxed text-text-muted">
              <strong className="text-text">Role: Staff.</strong> New members join with standard
              clinic access. A Super Admin can promote them to Admin later from their member
              profile if that trust is warranted.
              {trimmedEmail.length > 3 && isValidEmail(trimmedEmail) && (
                <>
                  {" "}
                  Invitation goes to <strong className="text-text">{trimmedEmail}</strong>.
                </>
              )}
            </p>
          </div>

          <DialogFooter className="pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={inviting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={inviting}>
              {inviting ? "Sending…" : "Send invitation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
