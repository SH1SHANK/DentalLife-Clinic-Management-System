/**
 * Invitation email rendering (Pass II WS10/WS11). Single source for the
 * clinic invitation email in HTML + plain text. All interpolated values
 * are administrator/recipient supplied and MUST be HTML-escaped here.
 * Sent only when a transactional provider is configured (RESEND_API_KEY +
 * RESEND_FROM); otherwise invitations are shared manually by the admin.
 */

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

export interface InvitationEmailInput {
  clinicName: string
  recipientName: string
  inviterName: string | null
  roleLabel: string
  link: string
  expiresAt: string
  message?: string | null
}

export function renderInvitationEmail(input: InvitationEmailInput): { subject: string; html: string; text: string } {
  const expires = new Date(input.expiresAt).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  })
  const inviterLine = input.inviterName
    ? `${escapeHtml(input.inviterName)} has invited you to join ${escapeHtml(input.clinicName)} on DentalLife as ${escapeHtml(input.roleLabel)}.`
    : `You have been invited to join ${escapeHtml(input.clinicName)} on DentalLife as ${escapeHtml(input.roleLabel)}.`
  const messageHtml = input.message?.trim()
    ? `<p style="margin:16px 0;padding:12px 16px;border-left:3px solid #2563eb;background:#f8fafc;color:#334155">${escapeHtml(input.message.trim())}</p>`
    : ""
  const subject = `You're invited to join ${input.clinicName} on DentalLife`
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px">
    <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:32px 28px">
      <p style="margin:0 0 4px;font-size:13px;font-weight:bold;color:#2563eb;letter-spacing:.02em">DENTALIFE</p>
      <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">You&rsquo;re invited</h1>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6">Hi ${escapeHtml(input.recipientName)},</p>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6">${inviterLine}</p>
      ${messageHtml}
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6">Accept your invitation to create your account or connect an existing one. You do not need to request access separately.</p>
      <p style="margin:0 0 20px"><a href="${escapeHtml(input.link)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;border-radius:8px">Accept your invitation</a></p>
      <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#475569">This invitation is for ${escapeHtml(input.recipientName)} and expires on ${escapeHtml(expires)} (Asia/Kolkata). If the button doesn&rsquo;t work, copy this link into your browser:</p>
      <p style="margin:0;font-size:13px;word-break:break-all"><a href="${escapeHtml(input.link)}" style="color:#2563eb">${escapeHtml(input.link)}</a></p>
      <p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#64748b">If you were not expecting this invitation, you can safely ignore this email.</p>
    </div>
    <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;text-align:center">DentalLife Clinic Management System</p>
  </div>
</body>
</html>`
  const text = [
    `Hi ${input.recipientName},`,
    "",
    input.inviterName
      ? `${input.inviterName} has invited you to join ${input.clinicName} on DentalLife as ${input.roleLabel}.`
      : `You have been invited to join ${input.clinicName} on DentalLife as ${input.roleLabel}.`,
    ...(input.message?.trim() ? ["", input.message.trim()] : []),
    "",
    "Accept your invitation to create your account or connect an existing one:",
    input.link,
    "",
    `This invitation expires on ${expires} (Asia/Kolkata). If you were not expecting it, you can safely ignore this email.`,
    "",
    "DentalLife Clinic Management System",
  ].join("\n")
  return { subject, html, text }
}

export function invitationShareText(input: InvitationEmailInput): string {
  const expires = new Date(input.expiresAt).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  return [
    `Hi ${input.recipientName}, you've been invited to join ${input.clinicName} on DentalLife as ${input.roleLabel}.`,
    `Set up your account here: ${input.link}`,
    `Please use your invited email address during setup. This invitation expires on ${expires}.`,
  ].join("\n")
}
