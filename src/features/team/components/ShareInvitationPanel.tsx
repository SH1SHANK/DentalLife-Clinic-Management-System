import * as React from "react"
import { Check, Copy, Mail, MessageCircle, Share2 } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Input } from "@/shared/ui/primitives/input"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { tokenFromLink, type InvitationResult } from "../api/invitations.ts"

interface ShareInvitationPanelProps {
  result: InvitationResult
  recipientName: string
  clinicName: string
  sendingEmail: boolean
  onSendEmail: (invitationId: string, token: string) => Promise<InvitationResult | null>
  onShared: (invitationId: string) => void
  onEmailSent?: (result: InvitationResult) => void
}

/**
 * Post-creation sharing surface for an invitation link (Pass II WS11).
 * The same link works across channels; possession alone never grants
 * access — acceptance requires the verified invited email (server-side).
 */
export function ShareInvitationPanel({
  result,
  recipientName,
  clinicName,
  sendingEmail,
  onSendEmail,
  onShared,
  onEmailSent,
}: ShareInvitationPanelProps) {
  const [copied, setCopied] = React.useState(false)
  const { link, invitation } = result
  const roleLabel = invitation.role === "admin" ? "Administrator" : "Staff member"
  const expires = new Date(invitation.expires_at).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  const shareText = [
    `Hi ${recipientName}, you've been invited to join ${clinicName} on DentalLife as ${roleLabel}.`,
    `Set up your account here: ${link}`,
    `Please use your invited email address during setup. This invitation expires on ${expires}.`,
  ].join("\n")

  const markShared = () => onShared(invitation.id)

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      notifySuccess("Invitation link copied.")
      markShared()
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      notifyError("Couldn't copy the link. Select it and copy manually.")
    }
  }

  async function nativeShare() {
    if (!navigator.share) return
    try {
      await navigator.share({ title: `Join ${clinicName} on DentalLife`, text: shareText, url: link })
      markShared()
    } catch {
      // User dismissed the share sheet — not an error.
    }
  }

  async function emailLink() {
    const token = tokenFromLink(link)
    if (!token) {
      notifyError("This invitation link can't be emailed. Copy and share it manually.")
      return
    }
    const sent = await onSendEmail(invitation.id, token)
    if (sent?.delivery === "sent") {
      notifySuccess(`Invitation emailed to ${invitation.email}.`)
      onEmailSent?.(sent)
    } else if (sent?.delivery === "failed") {
      notifyError("Email delivery failed. Share the link manually instead.")
    } else {
      notifyError("Email is not configured for this workspace. Share the link manually instead.")
    }
  }

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-surface-low/60 px-4 py-3">
        <p className="text-sm leading-relaxed text-text-muted">
          {result.delivery === "sent" ? (
            <>
              Emailed to <span className="font-medium text-text">{invitation.email}</span>. You can
              also share the same link another way below.
            </>
          ) : (
            <>
              Share this one-time link with{" "}
              <span className="font-medium text-text">{invitation.email}</span> ({roleLabel.toLowerCase()}).
              It expires {expires}. Possession of the link alone doesn&rsquo;t grant access — the
              recipient must verify the invited email during setup.
            </>
          )}
        </p>
      </div>

      <div className="flex gap-2">
        <Input
          readOnly
          value={link}
          aria-label="Invitation link"
          className="min-w-0 flex-1 text-xs"
          onFocus={(e) => e.target.select()}
        />
        <Button type="button" variant="secondary" className="h-10 shrink-0 pointer-coarse:h-11" onClick={() => void copyLink()}>
          {copied ? <Check data-icon="inline-start" aria-hidden="true" /> : <Copy data-icon="inline-start" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Button
          type="button"
          variant="outline"
          className="h-10 w-full pointer-coarse:h-11"
          disabled={sendingEmail || result.delivery === "sent"}
          loading={sendingEmail}
          onClick={() => void emailLink()}
        >
          <Mail data-icon="inline-start" aria-hidden="true" />
          {result.delivery === "sent" ? "Emailed" : "Send email"}
        </Button>
        <Button asChild variant="outline" className="h-10 w-full pointer-coarse:h-11">
          <a href={whatsappHref} target="_blank" rel="noreferrer" onClick={markShared}>
            <MessageCircle data-icon="inline-start" aria-hidden="true" />
            WhatsApp
          </a>
        </Button>
        {typeof navigator !== "undefined" && "share" in navigator ? (
          <Button type="button" variant="outline" className="h-10 w-full pointer-coarse:h-11" onClick={() => void nativeShare()}>
            <Share2 data-icon="inline-start" aria-hidden="true" />
            Share…
          </Button>
        ) : (
          <Button type="button" variant="outline" className="h-10 w-full pointer-coarse:h-11" onClick={() => void copyLink()}>
            <Share2 data-icon="inline-start" aria-hidden="true" />
            Copy link
          </Button>
        )}
      </div>
    </div>
  )
}
