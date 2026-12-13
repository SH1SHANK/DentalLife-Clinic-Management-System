import { useState, type FormEvent } from "react"
import { notifyError } from "@/shared/lib/toast"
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

  const handleInviteStaff = async (event: FormEvent) => {
    event.preventDefault()
    const fullName = inviteName.trim()
    const email = inviteEmail.trim().toLowerCase()
    if (fullName.length < 2) {
      notifyError("Enter the staff member's full name.")
      return
    }
    if (!isValidEmail(email)) {
      notifyError("Enter a valid email address.")
      return
    }
    if (await onInvite({ fullName, email, designation: inviteDesignation })) {
      setInviteName("")
      setInviteEmail("")
      setInviteDesignation("")
      onClose()
    }
  }

  return (
    <Dialog open={inviteOpen} onOpenChange={(open) => { if (!open && !inviting) onClose() }}>
      <DialogContent mobileSheet>
        <DialogHeader>
          <DialogTitle>Invite Staff Member</DialogTitle>
          <DialogDescription>
            Verified accounts get staff access immediately. To resend an expired invitation, enter the same email.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleInviteStaff}>
          <FieldGroup className="gap-4 py-2">
            <Field>
              <FieldLabel htmlFor="inv-name">Full name</FieldLabel>
              <Input
                id="inv-name"
                maxLength={120}
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Priya Sharma"
                disabled={inviting}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="inv-email">Email</FieldLabel>
              <Input
                id="inv-email"
                maxLength={254}
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="staff@clinic.example"
                disabled={inviting}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="inv-desig">
                Designation (optional)
              </FieldLabel>
              <Input
                id="inv-desig"
                maxLength={100}
                value={inviteDesignation}
                onChange={(e) => setInviteDesignation(e.target.value)}
                placeholder="Receptionist"
                disabled={inviting}
              />
            </Field>
          </FieldGroup>
          <DialogFooter className="pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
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
