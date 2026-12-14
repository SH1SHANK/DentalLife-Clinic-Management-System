import { formatKolkataDateTime } from "./date.ts"

/**
 * Standard plain-text invitation message (Pass II). One generator for
 * clipboard, WhatsApp, native share, and mailto composition — invitation
 * distribution is entirely administrator-managed through their own
 * messaging apps; DentalLife sends nothing on their behalf.
 */
export interface InvitationMessageInput {
  recipientName: string
  clinicName: string
  role: "staff" | "admin"
  link: string
  expiresAt: string
  recipientEmail: string
}

export function invitationRoleLabel(role: "staff" | "admin"): string {
  return role === "admin" ? "an Administrator" : "a Staff member"
}

export function buildInvitationMessage(input: InvitationMessageInput): string {
  const expires = formatKolkataDateTime(input.expiresAt)
  return [
    `Hi ${input.recipientName},`,
    "",
    input.clinicName === "DentalLife"
      ? `You've been invited to join DentalLife as ${invitationRoleLabel(input.role)}.`
      : `You've been invited to join ${input.clinicName} on DentalLife as ${invitationRoleLabel(input.role)}.`,
    "",
    "Open the link below to set up your account or sign in and activate your clinic workspace access:",
    "",
    input.link,
    "",
    `This invitation is valid until ${expires} and can only be accepted using ${input.recipientEmail}.`,
    "",
    "If you were not expecting this invitation, you can ignore this message.",
    "",
    "— DentalLife",
  ].join("\n")
}

export function invitationMailtoHref(input: InvitationMessageInput): string {
  const subject = `You're invited to join ${input.clinicName} on DentalLife`
  const body = buildInvitationMessage(input)
  return `mailto:${encodeURIComponent(input.recipientEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

export function invitationWhatsAppHref(input: InvitationMessageInput): string {
  return `https://wa.me/?text=${encodeURIComponent(buildInvitationMessage(input))}`
}
