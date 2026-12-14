export const CLINIC_TIMEZONE = "Asia/Kolkata"
export const OPD_START_HOUR = 9
export const OPD_END_HOUR = 20
export const SLOT_GRANULARITY_MINUTES = 15

const datePartsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: CLINIC_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})
const timePartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: CLINIC_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})
const shortDateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: CLINIC_TIMEZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
})

/**
 * Returns today's date in YYYY-MM-DD format in Asia/Kolkata.
 */
/** Current epoch ms (impurity encapsulated at this boundary for lint purity). */
export function currentEpochMs(): number {
  return Date.now()
}

/** Current Date instance (see currentEpochMs). */
export function currentDate(): Date {
  return new Date()
}

/** Current ISO timestamp string (see currentEpochMs). */
export function currentIsoTimestamp(): string {
  return new Date().toISOString()
}

/** Current calendar year (see currentEpochMs). */
export function currentYear(): number {
  return new Date().getFullYear()
}

export function getTodayInKolkata(now: Date = new Date()): string {
  const parts = datePartsFormatter.formatToParts(now)
  const y = parts.find((p) => p.type === "year")?.value ?? "2026"
  const m = parts.find((p) => p.type === "month")?.value ?? "01"
  const d = parts.find((p) => p.type === "day")?.value ?? "01"
  return `${y}-${m}-${d}`
}

/**
 * Returns current time in HH:mm (24h) format in Asia/Kolkata.
 */
export function getCurrentTimeInKolkata(now: Date = new Date()): string {
  const parts = timePartsFormatter.formatToParts(now)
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
    return shortDateFormatter.format(utcDate)
  }
  const parsed = new Date(dateInput)
  if (Number.isNaN(parsed.getTime())) return dateInput
  return shortDateFormatter.format(parsed)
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
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440
  const hours = Math.floor(wrapped / 60)
  const minute = wrapped % 60
  const period = hours >= 12 ? "PM" : "AM"
  const hour12 = hours % 12 || 12
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`
}

const kolkataTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
})

/**
 * Formats the current time in Asia/Kolkata as "h:mm am/pm".
 */
export function formatCurrentTime12hInKolkata(): string {
  return kolkataTimeFormatter.format(new Date())
}

const calFormatters = new Map<string, Intl.DateTimeFormat>()
function calFmt(key: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let fmt = calFormatters.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", options)
    calFormatters.set(key, fmt)
  }
  return fmt
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
  return next
}

export function addWeeks(date: Date, weeks: number): Date {
  return addDays(date, weeks * 7)
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth() + months, date.getDate())
  if (next.getMonth() !== ((date.getMonth() + months) % 12 + 12) % 12) {
    next.setDate(0)
  }
  return next
}

export function startOfWeek(date: Date, options?: { weekStartsOn?: number }): Date {
  const weekStartsOn = options?.weekStartsOn ?? 0
  const diff = (date.getDay() - weekStartsOn + 7) % 7
  return addDays(date, -diff)
}

export function endOfWeek(date: Date, options?: { weekStartsOn?: number }): Date {
  return addDays(startOfWeek(date, options), 6)
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}

export function eachDayOfInterval({ start, end }: { start: Date; end: Date }): Date[] {
  const days: Date[] = []
  let cur = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const endMs = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime()
  while (cur.getTime() <= endMs) {
    days.push(cur)
    cur = addDays(cur, 1)
  }
  return days
}

export function formatCalendarDate(date: Date, pattern: string): string {
  switch (pattern) {
    case "yyyy-MM-dd": {
      const y = date.getFullYear()
      const m = String(date.getMonth() + 1).padStart(2, "0")
      const d = String(date.getDate()).padStart(2, "0")
      return `${y}-${m}-${d}`
    }
    case "d":
      return String(date.getDate())
    case "d, yyyy":
      return `${date.getDate()}, ${date.getFullYear()}`
    case "EEEE":
      return calFmt("EEEE", { weekday: "long" }).format(date)
    case "EEE":
      return calFmt("EEE", { weekday: "short" }).format(date)
    case "EEE, MMM d":
      return calFmt("EEE, MMM d", { weekday: "short", month: "short", day: "numeric" }).format(date)
    case "MMMM":
      return calFmt("MMMM", { month: "long" }).format(date)
    case "MMMM yyyy":
      return calFmt("MMMM yyyy", { month: "long", year: "numeric" }).format(date)
    case "MMM yyyy":
      return calFmt("MMM yyyy", { month: "short", year: "numeric" }).format(date)
    case "MMMM d":
      return calFmt("MMMM d", { month: "long", day: "numeric" }).format(date)
    case "MMM d":
      return calFmt("MMM d", { month: "short", day: "numeric" }).format(date)
    case "MMM d, yyyy":
      return calFmt("MMM d, yyyy", { month: "short", day: "numeric", year: "numeric" }).format(date)
    case "EEEE, MMM d":
      return calFmt("EEEE, MMM d", { weekday: "long", month: "short", day: "numeric" }).format(date)
    case "EEEE, MMMM d":
      return calFmt("EEEE, MMMM d", { weekday: "long", month: "long", day: "numeric" }).format(date)
    case "EEEE, MMMM d, yyyy":
      return calFmt("EEEE, MMMM d, yyyy", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(date)
    case "EEEE, d MMMM yyyy":
      return `${calFmt("EEEE", { weekday: "long" }).format(date)}, ${date.getDate()} ${calFmt("MMMM yyyy", { month: "long", year: "numeric" }).format(date)}`
    default:
      return date.toDateString()
  }
}
