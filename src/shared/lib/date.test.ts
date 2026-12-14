import { describe, expect, it } from "vitest"
import {
  addDays,
  addMonths,
  addWeeks,
  CLINIC_TIMEZONE,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  formatCalendarDate,
  formatDateIN,
  formatTime12h,
  formatMinutes12h,
  getCurrentTimeInKolkata,
  getTodayInKolkata,
  isoToKolkataParts,
  isValidDateKey,
  kolkataDateTimeToIso,
  parseDateDDMMYYYY,
  parseTimeToMinutes,
  startOfMonth,
  startOfWeek,
  isSameMonth,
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

    it("rolls over exactly at IST midnight (18:30Z), not before", () => {
      // Pass II WS3.5 boundary: 18:29Z = 23:59 IST same day;
      // 18:30Z = 00:00 IST next day — independent of the browser timezone.
      expect(getTodayInKolkata(new Date("2026-12-10T18:29:00Z"))).toBe("2026-12-10")
      expect(getTodayInKolkata(new Date("2026-12-10T18:30:00Z"))).toBe("2026-12-11")
      // Year boundary at the same instant.
      expect(getTodayInKolkata(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01-01")
    })

    it("round-trips leap day through Kolkata ISO conversion", () => {
      const iso = kolkataDateTimeToIso("2028-02-29", "23:45")
      const parts = isoToKolkataParts(iso)
      expect(parts.date).toBe("2028-02-29")
      expect(parts.timeLabel).toContain("11:45")
      expect(getTodayInKolkata(new Date("2028-02-29T18:30:00Z"))).toBe("2028-03-01")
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

  // Phase 10.2 regression cases for the native date helpers that replaced
  // date-fns: timezone, leap-year, and month-boundary behavior.
  describe("addMonths month-boundary and leap-year cases", () => {
    const ymd = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

    it("clamps Jan 31 to Feb 29 in a leap year", () => {
      expect(ymd(addMonths(new Date(2024, 0, 31), 1))).toBe("2024-02-29")
    })

    it("clamps Jan 31 to Feb 28 in a common year", () => {
      expect(ymd(addMonths(new Date(2025, 0, 31), 1))).toBe("2025-02-28")
    })

    it("clamps Mar 31 back to Feb 28/29 when subtracting a month", () => {
      expect(ymd(addMonths(new Date(2025, 2, 31), -1))).toBe("2025-02-28")
      expect(ymd(addMonths(new Date(2024, 2, 31), -1))).toBe("2024-02-29")
    })

    it("crosses the year boundary in both directions", () => {
      expect(ymd(addMonths(new Date(2026, 11, 31), 1))).toBe("2027-01-31")
      expect(ymd(addMonths(new Date(2026, 0, 31), -1))).toBe("2025-12-31")
    })

    it("preserves the day when the target month is longer", () => {
      expect(ymd(addMonths(new Date(2026, 9, 31), 1))).toBe("2026-11-30")
      expect(ymd(addMonths(new Date(2026, 5, 15), 13))).toBe("2027-07-15")
    })
  })

  describe("calendar arithmetic regressions", () => {
    const ymd = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

    it("addDays/addWeeks cross month and leap-day boundaries", () => {
      expect(ymd(addDays(new Date(2024, 1, 28), 1))).toBe("2024-02-29")
      expect(ymd(addDays(new Date(2025, 1, 28), 1))).toBe("2025-03-01")
      expect(ymd(addWeeks(new Date(2026, 11, 28), 1))).toBe("2027-01-04")
      expect(ymd(addDays(new Date(2026, 0, 1), -1))).toBe("2025-12-31")
    })

    it("startOfWeek/endOfWeek honor Monday-first weeks", () => {
      const wed = new Date(2026, 11, 9) // Wednesday
      expect(ymd(startOfWeek(wed, { weekStartsOn: 1 }))).toBe("2026-12-07")
      expect(ymd(endOfWeek(wed, { weekStartsOn: 1 }))).toBe("2026-12-13")
      expect(ymd(startOfWeek(wed))).toBe(wed.getDay() === 0 ? "2026-12-06" : ymd(addDays(wed, -wed.getDay())))
    })

    it("startOfMonth/endOfMonth handle leap February", () => {
      expect(ymd(startOfMonth(new Date(2024, 1, 15)))).toBe("2024-02-01")
      expect(ymd(endOfMonth(new Date(2024, 1, 15)))).toBe("2024-02-29")
      expect(ymd(endOfMonth(new Date(2025, 1, 15)))).toBe("2025-02-28")
      expect(ymd(endOfMonth(new Date(2026, 11, 15)))).toBe("2026-12-31")
    })

    it("eachDayOfInterval spans a leap month boundary inclusively", () => {
      const days = eachDayOfInterval({
        start: new Date(2024, 1, 27),
        end: new Date(2024, 2, 1),
      }).map(ymd)
      expect(days).toEqual(["2024-02-27", "2024-02-28", "2024-02-29", "2024-03-01"])
    })

    it("isSameMonth ignores day and time", () => {
      expect(isSameMonth(new Date(2026, 11, 1), new Date(2026, 11, 31))).toBe(true)
      expect(isSameMonth(new Date(2026, 11, 31), new Date(2027, 0, 1))).toBe(false)
    })
  })

  describe("formatCalendarDate and minutes formatting", () => {
    it("formats the supported patterns", () => {
      const d = new Date(2026, 11, 10)
      expect(formatCalendarDate(d, "yyyy-MM-dd")).toBe("2026-12-10")
      expect(formatCalendarDate(d, "MMMM yyyy")).toBe("December 2026")
      expect(formatCalendarDate(d, "MMMM d")).toBe("December 10")
      expect(formatCalendarDate(d, "EEEE, d MMMM yyyy")).toBe(
        "Thursday, 10 December 2026",
      )
    })

    it("formatMinutes12h handles midnight reset and day end", () => {
      expect(formatMinutes12h(0)).toBe("12:00 AM")
      expect(formatMinutes12h(720)).toBe("12:00 PM")
      expect(formatMinutes12h(1439)).toBe("11:59 PM")
      expect(formatMinutes12h(1500)).toBe("1:00 AM")
    })
  })

  describe("parseDateDDMMYYYY and date-key edge cases", () => {
    it("accepts leap day only in leap years", () => {
      expect(parseDateDDMMYYYY("29/02/2024")).toBe("2024-02-29")
      expect(parseDateDDMMYYYY("29/02/2025")).toBeNull()
      expect(parseDateDDMMYYYY("31/04/2026")).toBeNull()
      expect(parseDateDDMMYYYY("1-1-2026")).toBe("2026-01-01")
    })

    it("rejects zero month/day date keys", () => {
      expect(isValidDateKey("2026-00-10")).toBe(false)
      expect(isValidDateKey("2026-12-00")).toBe(false)
      expect(isValidDateKey("2026-04-31")).toBe(false)
    })
  })
})
