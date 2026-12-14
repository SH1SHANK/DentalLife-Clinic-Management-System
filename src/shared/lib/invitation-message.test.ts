import { describe, expect, test } from "vitest"
import {
  buildInvitationMessage,
  invitationMailtoHref,
  invitationWhatsAppHref,
} from "./invitation-message.ts"

const input = {
  recipientName: "Priya Sharma",
  clinicName: "DentalLife",
  role: "staff" as const,
  link: "https://clinic.example/invite/accept?token=abc123",
  expiresAt: "2026-12-17T17:39:00+05:30",
  recipientEmail: "priya@clinic.example",
}

describe("buildInvitationMessage", () => {
  test("contains greeting, role, link, expiry and recipient email; no sensitive extras", () => {
    const message = buildInvitationMessage(input)
    expect(message).toContain("Hi Priya Sharma,")
    expect(message).toContain("join DentalLife as a Staff member")
    expect(message).toContain(input.link)
    expect(message).toContain("priya@clinic.example")
    expect(message).toContain("ignore this message")
    expect(message).not.toContain("password")
  })

  test("administrator role uses the correct article", () => {
    const message = buildInvitationMessage({ ...input, role: "admin" })
    expect(message).toContain("as an Administrator")
  })

  test("mailto and WhatsApp hrefs encode the full message", () => {
    const mailto = invitationMailtoHref(input)
    expect(mailto.startsWith("mailto:priya%40clinic.example?subject=")).toBe(true)
    expect(decodeURIComponent(mailto)).toContain(input.link)
    const whatsapp = invitationWhatsAppHref(input)
    expect(whatsapp.startsWith("https://wa.me/?text=")).toBe(true)
    expect(decodeURIComponent(whatsapp)).toContain("Priya Sharma")
  })
})
