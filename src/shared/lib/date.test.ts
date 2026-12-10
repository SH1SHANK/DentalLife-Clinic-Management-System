import { describe, expect, it } from "vitest"
import {
  CLINIC_TIMEZONE,
  formatDateIN,
  formatTime12h,
  getCurrentTimeInKolkata,
  getTodayInKolkata,
  isoToKolkataParts,
  isValidDateKey,
  kolkataDateTimeToIso,
  parseTimeToMinutes,
} from "./date"

describe("date utilities", () => {
  describe("CLINIC_TIMEZONE", () => {
    it("uses Asia/Kolkata", () => {
      expect(CLINIC_TIMEZONE).toBe("Asia/Kolkata")
    })
  })

  describe("getTodayInKolkata", () => {
    it("returns YYYY-MM-DD format", () => {
      const result = getTodayInKolkata(new Date("2026-12-10T10:30:00+05:30"))
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    })

    it("returns correct date for Kolkata timezone", () => {
      // 2026-12-10T10:30:00+05:30 is 2026-12-10T05:00:00Z
      const result = getTodayInKolkata(new Date("2026-12-10T10:30:00+05:30"))
      expect(result).toBe("2026-12-10")
    })

    it("handles midnight boundary in Kolkata", () => {
      // 2026-12-10T23:30:00Z is 2026-12-11T05:00:00+05:30 (next day in Kolkata)
      const result = getTodayInKolkata(new Date("2026-12-10T23:30:00Z"))
      expect(result).toBe("2026-12-11")
    })

    it("handles year boundary", () => {
      // 2026-12-31T23:30:00Z is 2027-01-01T05:00:00+05:30 (next year in Kolkata)
      const result = getTodayInKolkata(new Date("2026-12-31T23:30:00Z"))
      expect(result).toBe("2027-01-01")
    })

    it("is independent of browser timezone", () => {
      // Same UTC time should always return same Kolkata date
      const utcTime = new Date("2026-06-15T12:00:00Z")
      const result = getTodayInKolkata(utcTime)
      expect(result).toBe("2026-06-15")
    })
  })

  describe("getCurrentTimeInKolkata", () => {
    it("returns HH:mm format", () => {
      const result = getCurrentTimeInKolkata(new Date("2026-12-10T10:30:00+05:30"))
      expect(result).toMatch(/^\d{2}:\d{2}$/)
    })

    it("returns correct time for Kolkata timezone", () => {
      const result = getCurrentTimeInKolkata(new Date("2026-12-10T10:30:00+05:30"))
      expect(result).toBe("10:30")
    })

    it("handles afternoon time", () => {
      const result = getCurrentTimeInKolkata(new Date("2026-12-10T15:45:00+05:30"))
      expect(result).toBe("15:45")
    })

    it("handles midnight", () => {
      const result = getCurrentTimeInKolkata(new Date("2026-12-10T00:00:00+05:30"))
      expect(result).toBe("00:00")
    })
  })

  describe("formatDateIN", () => {
    it("formats YYYY-MM-DD as 'd MMM yyyy'", () => {
      const result = formatDateIN("2026-12-10")
      expect(result).toBe("10 Dec 2026")
    })

    it("formats ISO timestamp in Kolkata timezone", () => {
      const result = formatDateIN("2026-12-10T10:30:00+05:30")
      expect(result).toBe("10 Dec 2026")
    })

    it("handles empty string", () => {
      expect(formatDateIN("")).toBe("")
    })

    it("handles invalid date", () => {
      expect(formatDateIN("invalid")).toBe("invalid")
    })
  })

  describe("formatTime12h", () => {
    it("converts morning time", () => {
      expect(formatTime12h("09:30")).toBe("09:30 AM")
    })

    it("converts afternoon time", () => {
      expect(formatTime12h("14:45")).toBe("02:45 PM")
    })

    it("converts noon", () => {
      expect(formatTime12h("12:00")).toBe("12:00 PM")
    })

    it("converts midnight", () => {
      expect(formatTime12h("00:00")).toBe("12:00 AM")
    })

    it("handles invalid input", () => {
      expect(formatTime12h("invalid")).toBe("invalid")
    })
  })

  describe("parseTimeToMinutes", () => {
    it("parses 24h format", () => {
      expect(parseTimeToMinutes("09:30")).toBe(570)
      expect(parseTimeToMinutes("14:45")).toBe(885)
      expect(parseTimeToMinutes("00:00")).toBe(0)
      expect(parseTimeToMinutes("23:59")).toBe(1439)
    })

    it("parses 12h AM format", () => {
      expect(parseTimeToMinutes("09:30 AM")).toBe(570)
      expect(parseTimeToMinutes("12:00 AM")).toBe(0)
      expect(parseTimeToMinutes("12:30 AM")).toBe(30)
    })

    it("parses 12h PM format", () => {
      expect(parseTimeToMinutes("12:00 PM")).toBe(720)
      expect(parseTimeToMinutes("02:45 PM")).toBe(885)
      expect(parseTimeToMinutes("11:59 PM")).toBe(1439)
    })

    it("handles whitespace", () => {
      expect(parseTimeToMinutes("  09:30  ")).toBe(570)
    })

    it("returns 0 for invalid input", () => {
      expect(parseTimeToMinutes("invalid")).toBe(0)
    })
  })

  describe("kolkataDateTimeToIso", () => {
    it("creates ISO string with +05:30 offset", () => {
      const result = kolkataDateTimeToIso("2026-12-10", "10:30")
      expect(result).toBe("2026-12-10T10:30:00+05:30")
    })

    it("handles midnight", () => {
      const result = kolkataDateTimeToIso("2026-12-10", "00:00")
      expect(result).toBe("2026-12-10T00:00:00+05:30")
    })

    it("handles end of day", () => {
      const result = kolkataDateTimeToIso("2026-12-10", "23:59")
      expect(result).toBe("2026-12-10T23:59:00+05:30")
    })
  })

  describe("isoToKolkataParts", () => {
    it("extracts date, time24, and timeLabel from ISO", () => {
      const result = isoToKolkataParts("2026-12-10T10:30:00+05:30")
      expect(result.date).toBe("2026-12-10")
      expect(result.time24).toBe("10:30")
      expect(result.timeLabel).toBe("10:30 AM")
    })

    it("handles afternoon time", () => {
      const result = isoToKolkataParts("2026-12-10T15:45:00+05:30")
      expect(result.date).toBe("2026-12-10")
      expect(result.time24).toBe("15:45")
      expect(result.timeLabel).toBe("03:45 PM")
    })

    it("converts UTC to Kolkata time", () => {
      // 2026-12-10T05:00:00Z is 2026-12-10T10:30:00+05:30
      const result = isoToKolkataParts("2026-12-10T05:00:00Z")
      expect(result.date).toBe("2026-12-10")
      expect(result.time24).toBe("10:30")
    })

    it("handles day boundary crossing", () => {
      // 2026-12-10T23:30:00Z is 2026-12-11T05:00:00+05:30
      const result = isoToKolkataParts("2026-12-10T23:30:00Z")
      expect(result.date).toBe("2026-12-11")
      expect(result.time24).toBe("05:00")
    })
  })

  describe("isValidDateKey", () => {
    it("accepts valid dates", () => {
      expect(isValidDateKey("2026-12-10")).toBe(true)
      expect(isValidDateKey("2026-02-28")).toBe(true)
      expect(isValidDateKey("2024-02-29")).toBe(true) // leap year
    })

    it("rejects invalid dates", () => {
      expect(isValidDateKey("2026-13-01")).toBe(false)
      expect(isValidDateKey("2026-02-30")).toBe(false)
      expect(isValidDateKey("2025-02-29")).toBe(false) // not leap year
      expect(isValidDateKey("invalid")).toBe(false)
    })
  })

  describe("timezone consistency", () => {
    it("all functions use Asia/Kolkata consistently", () => {
      const testDate = new Date("2026-06-15T12:00:00Z")
      
      // All should interpret this as 2026-06-15 in Kolkata (17:30 IST)
      expect(getTodayInKolkata(testDate)).toBe("2026-06-15")
      expect(getCurrentTimeInKolkata(testDate)).toBe("17:30")
      
      const parts = isoToKolkataParts(testDate.toISOString())
      expect(parts.date).toBe("2026-06-15")
      expect(parts.time24).toBe("17:30")
    })

    it("handles Kolkata offset correctly (+05:30)", () => {
      // UTC noon should be 17:30 in Kolkata (5:30 PM)
      const utcNoon = new Date("2026-06-15T12:00:00Z")
      expect(getCurrentTimeInKolkata(utcNoon)).toBe("17:30")
    })
  })
})
