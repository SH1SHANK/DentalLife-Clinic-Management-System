export const CLINIC_TIMEZONE = "Asia/Kolkata"
export const OPD_START_HOUR = 9
export const OPD_END_HOUR = 20
export const SLOT_GRANULARITY_MINUTES = 15

/**
 * Returns today's date in YYYY-MM-DD format in Asia/Kolkata.
 */
export function getTodayInKolkata(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CLINIC_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)
  const y = parts.find((p) => p.type === "year")?.value ?? "2026"
  const m = parts.find((p) => p.type === "month")?.value ?? "01"
  const d = parts.find((p) => p.type === "day")?.value ?? "01"
  return `${y}-${m}-${d}`
}

/**
 * Returns current time in HH:mm (24h) format in Asia/Kolkata.
 */
export function getCurrentTimeInKolkata(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CLINIC_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now)
  const h = parts.find((p) => p.type === "hour")?.value ?? "09"
  const m = parts.find((p) => p.type === "minute")?.value ?? "00"
  return `${h}:${m}`
}

/**
 * Formats a YYYY-MM-DD date string or ISO timestamp for en-IN (e.g., "8 Dec 2026").
 */
export function formatDateIN(dateInput: string): string {
  if (!dateInput) return ""
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    const [y, m, d] = dateInput.split("-").map(Number)
    const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: CLINIC_TIMEZONE,
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(utcDate)
  }
  const parsed = new Date(dateInput)
  if (Number.isNaN(parsed.getTime())) return dateInput
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: CLINIC_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed)
}

/**
 * Converts 24h "HH:mm" to 12-hour "hh:mm AM/PM".
 */
export function formatTime12h(time24: string): string {
  const [hStr, mStr] = time24.split(":")
  const h = Number(hStr)
  const m = Number(mStr)
  if (Number.isNaN(h) || Number.isNaN(m)) return time24
  const period = h >= 12 ? "PM" : "AM"
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${period}`
}

/**
 * Converts 12h "hh:mm AM/PM" or 24h "HH:mm" to minutes since midnight.
 */
export function parseTimeToMinutes(timeStr: string): number {
  const trimmed = timeStr.trim().toUpperCase()
  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/)
  if (ampmMatch) {
    let h = Number(ampmMatch[1])
    const m = Number(ampmMatch[2])
    const period = ampmMatch[3]
    if (period === "PM" && h !== 12) h += 12
    if (period === "AM" && h === 12) h = 0
    return h * 60 + m
  }
  const h24Match = trimmed.match(/^(\d{1,2}):(\d{2})$/)
  if (h24Match) {
    return Number(h24Match[1]) * 60 + Number(h24Match[2])
  }
  return 0
}

/**
 * Converts a local Asia/Kolkata date ("YYYY-MM-DD") and time ("HH:mm") to an ISO string with +05:30 offset.
 */
export function kolkataDateTimeToIso(dateStr: string, time24: string): string {
  return `${dateStr}T${time24}:00+05:30`
}

/**
 * Extracts YYYY-MM-DD, HH:mm, and 12h label in Asia/Kolkata from an ISO timestamp.
 */
export function isoToKolkataParts(iso: string): {
  date: string
  time24: string
  timeLabel: string
} {
  const d = new Date(iso)
  const date = getTodayInKolkata(d)
  const time24 = getCurrentTimeInKolkata(d)
  return {
    date,
    time24,
    timeLabel: formatTime12h(time24),
  }
}

/**
 * Formats "YYYY-MM-DD" as "DD/MM/YYYY".
 */
export function formatDateDDMMYYYY(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate
  const [y, m, d] = isoDate.split("-")
  return `${d}/${m}/${y}`
}

/** Validates a calendar date without interpreting it in the viewer's timezone. */
export function isValidDateKey(value: string): boolean {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return false
  const [, year, month, day] = match.map(Number)
  const date = new Date(Date.UTC(year, month - 1, day, 12))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

/**
 * Parses "DD/MM/YYYY" (or "D/M/YYYY") to "YYYY-MM-DD" if valid, else null.
 */
export function parseDateDDMMYYYY(input: string): string | null {
  const match = input.trim().match(new RegExp("^(\\d{1,2})[/-](\\d{1,2})[/-](\\d{4})$"))
  if (!match) return null
  const d = Number(match[1])
  const m = Number(match[2])
  const y = Number(match[3])
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null
  const dateKey = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  return isValidDateKey(dateKey) ? dateKey : null
}

/**
 * Formats an ISO timestamp in Asia/Kolkata as "dd MMM yyyy, h:mm am/pm".
 */
export function formatKolkataDateTime(value: string | null): string {
  if (!value) return "—"
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value))
}

/**
 * Formats minutes since midnight (e.g. 570 -> "9:30 AM").
 */
export function formatMinutes12h(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60)
  const minute = totalMinutes % 60
  const period = hours >= 12 ? "PM" : "AM"
  const hour12 = hours % 12 || 12
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`
}

/**
 * Formats the current time in Asia/Kolkata as "h:mm am/pm".
 */
export function formatCurrentTime12hInKolkata(): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date())
}
