import { describe, expect, test } from "vitest"
import {
  APPOINTMENT_STATUS,
  APPOINTMENT_STATUS_ORDER,
  getStatusMeta,
} from "./status"

describe("appointment status model", () => {
  test("APPOINTMENT_STATUS has all four statuses", () => {
    expect(Object.keys(APPOINTMENT_STATUS)).toEqual([
      "scheduled",
      "completed",
      "cancelled",
      "no_show",
    ])
  })

  test("APPOINTMENT_STATUS_ORDER matches APPOINTMENT_STATUS keys", () => {
    expect(APPOINTMENT_STATUS_ORDER).toEqual([
      "scheduled",
      "completed",
      "cancelled",
      "no_show",
    ])
  })

  test("getStatusMeta returns metadata for valid status", () => {
    const meta = getStatusMeta("scheduled")
    expect(meta.label).toBe("Scheduled")
    expect(meta.bg).toBe("var(--status-scheduled-bg)")
    expect(meta.fg).toBe("var(--status-scheduled-fg)")
    expect(meta.dot).toContain("bg-[var(--status-scheduled-fg)]")
    expect(meta.tone).toContain("bg-[var(--status-scheduled-bg)]")
  })

  test("getStatusMeta throws for unknown status", () => {
    expect(() => getStatusMeta("invalid" as any)).toThrow(
      "Unknown appointment status: invalid"
    )
  })

  test("each status has required metadata fields", () => {
    for (const status of APPOINTMENT_STATUS_ORDER) {
      const meta = getStatusMeta(status)
      expect(meta.label).toBeTruthy()
      expect(meta.bg).toBeTruthy()
      expect(meta.fg).toBeTruthy()
      expect(meta.dot).toBeTruthy()
      expect(meta.tone).toBeTruthy()
    }
  })
})
