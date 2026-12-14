import * as React from "react"
import { Check, Copy, Mail, MessageCircle, Share2 } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Input } from "@/shared/ui/primitives/input"
import { notifySuccess } from "@/shared/lib/toast"
import {
  buildInvitationMessage,
  invitationMailtoHref,
  invitationWhatsAppHref,
  type InvitationMessageInput,
} from "@/shared/lib/invitation-message"
import type { InvitationResult } from "../api/invitations.ts"

interface ShareInvitationPanelProps {
  result: InvitationResult
  recipientName: string
  clinicName: string
  /** Called after the admin shares via any channel (list refresh). */
  onShared: (invitationId: string) => void
}

/**
 * Manual sharing surface for a freshly generated invitation link.
 * DentalLife sends nothing itself: every action (copy, WhatsApp, email
 * client, native share) runs on the administrator's device. The link is
 * shown only here, immediately after creation/regeneration — tokens are
 * stored solely as hashes, so older pending invitations are shared by
 * generating a replacement link.
 */
export function ShareInvitationPanel({
  result,
  recipientName,
  clinicName,
  onShared,
}: ShareInvitationPanelProps) {
  const [copied, setCopied] = React.useState(false)
  const { link, invitation } = result
  const messageInput: InvitationMessageInput = {
    recipientName,
    clinicName,
    role: invitation.role === "admin" ? "admin" : "staff",
    link,
    expiresAt: invitation.expires_at,
    recipientEmail: invitation.email,
  }
  const expires = new Date(invitation.expires_at).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  const message = buildInvitationMessage(messageInput)

  async function copyText(value: string, successMessage: string) {
    try {
      await navigator.clipboard.writeText(value)
      notifySuccess(successMessage)
      onShared(invitation.id)
      return true
    } catch {
      return false
    }
  }

  async function copyLink() {
    if (await copyText(link, "Invitation link copied.")) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    }
  }

  async function copyMessage() {
    await copyText(message, "Invitation message copied.")
  }

  async function nativeShare() {
    if (!("share" in navigator)) return
    try {
      await navigator.share({ title: `Join ${clinicName} on DentalLife`, text: message, url: link })
      onShared(invitation.id)
    } catch {
      // User dismissed the share sheet — not an error.
    }
  }

  const canNativeShare = typeof navigator !== "undefined" && "share" in navigator

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-surface-low/60 px-4 py-3">
        <p className="text-sm leading-relaxed text-text-muted">
          Share this one-time link with{" "}
          <span className="font-medium text-text">{invitation.email}</span> — it expires {expires}.
          DentalLife doesn&rsquo;t send it for you: use your own email, WhatsApp, or messaging app.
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
        <Button type="button" variant="primary" className="h-10 shrink-0 pointer-coarse:h-11" onClick={() => void copyLink()}>
          {copied ? <Check data-icon="inline-start" aria-hidden="true" /> : <Copy data-icon="inline-start" aria-hidden="true" />}
          {copied ? "Copied" : "Copy invitation link"}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button asChild variant="outline" className="h-10 w-full pointer-coarse:h-11">
          <a href={invitationWhatsAppHref(messageInput)} target="_blank" rel="noreferrer" onClick={() => onShared(invitation.id)}>
            <MessageCircle data-icon="inline-start" aria-hidden="true" />
            Share via WhatsApp
          </a>
        </Button>
        <Button asChild variant="outline" className="h-10 w-full pointer-coarse:h-11">
          <a href={invitationMailtoHref(messageInput)} onClick={() => onShared(invitation.id)}>
            <Mail data-icon="inline-start" aria-hidden="true" />
            Share via email
          </a>
        </Button>
        {canNativeShare ? (
          <Button type="button" variant="outline" className="h-10 w-full pointer-coarse:h-11" onClick={() => void nativeShare()}>
            <Share2 data-icon="inline-start" aria-hidden="true" />
            Share…
          </Button>
        ) : null}
        <Button type="button" variant="outline" className="h-10 w-full pointer-coarse:h-11" onClick={() => void copyMessage()}>
          <Copy data-icon="inline-start" aria-hidden="true" />
          Copy invitation message
        </Button>
      </div>
    </div>
  )
}
