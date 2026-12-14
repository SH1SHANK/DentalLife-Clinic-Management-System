import type { NormalizedAppointment } from "@/features/appointments"
import {
  CLINIC_TIMEZONE,
  OPD_END_HOUR,
  OPD_START_HOUR,
  formatMinutes12h,
  getCurrentTimeInKolkata,
  getTodayInKolkata,
  isoToKolkataParts,
  parseTimeToMinutes,
} from "@/shared/lib/date"

/**
 * Pure derivation layer for the Today dashboard.
 *
 * One authoritative place classifies today's appointments (overdue /
 * scheduled now / upcoming), derives counts and attention items, builds
 * the Next Up ordering, groups the upcoming week, and generates the
 * personalised greeting + daily briefing. Everything is computed from
 * existing snapshot data — no network, no invented clinical states, and
 * nothing here mutates persisted appointment status.
 */

export type NextUpKind = "overdue" | "current" | "future"

export interface NextUpItem {
  appointment: NormalizedAppointment
  kind: NextUpKind
  /** Featured = first actionable entry in the timeline. */
  featured: boolean
  /** e.g. "Needs attention" | "Scheduled now" | "Next appointment" | null */
  featuredLabel: string | null
  /** e.g. "In 35 min" | "Scheduled now" | "15 min overdue" */
  relativeLabel: string
  /** Start time without a leading zero, e.g. "9:30 AM". */
  startLabel: string
  endLabel: string
  durationLabel: string
}

export type TodayEmptyKind = "clear" | "completed" | "cancelled" | "settled"

export interface UpcomingGroup {
  date: string
  heading: string
  items: NormalizedAppointment[]
}

export interface TodayDerivation {
  todayKey: string
  nowMinutes: number
  total: number
  completed: number
  cancelled: number
  noShow: number
  /** Scheduled appointments (overdue + in-window + future). */
  remaining: number
  overdue: NormalizedAppointment[]
  current: NormalizedAppointment[]
  nextUpItems: NextUpItem[]
  /** Completed today with no linked visit record (reliably derivable). */
  completedWithoutVisit: NormalizedAppointment[]
  /** Completed / cancelled / no-show today, most recent first. */
  activity: NormalizedAppointment[]
  /** Null when Next Up has actionable entries. */
  emptyKind: TodayEmptyKind | null
  /** First scheduled appointment after today (bounded week window). */
  nextFuture: NormalizedAppointment | null
  /**
   * Appointment featured inside Next Up's completed-day preview. It is
   * excluded from the Upcoming Appointments preview so the same future
   * appointment never renders twice on the dashboard.
   */
  featuredFutureId: string | null
  /** True when more future appointments exist beyond the preview cap. */
  hasMoreUpcoming: boolean
  upcomingGroups: UpcomingGroup[]
}

export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10)
}

function compareStartThenId(
  a: NormalizedAppointment,
  b: NormalizedAppointment,
): number {
  const byStart = a.start_at.localeCompare(b.start_at)
  return byStart !== 0 ? byStart : a.id.localeCompare(b.id)
}

function formatOverdueLabel(ms: number): string {
  const totalMinutes = Math.floor(ms / 60_000)
  if (totalMinutes < 1) return "Overdue"
  if (totalMinutes < 60) return `${totalMinutes} min overdue`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes === 0
    ? `${hours} hr overdue`
    : `${hours} hr ${minutes} min overdue`
}

function formatFutureLabel(ms: number): string {
  const totalMinutes = Math.floor(ms / 60_000)
  if (totalMinutes < 1) return "Scheduled now"
  if (totalMinutes < 60) return `In ${totalMinutes} min`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (minutes === 0) return hours === 1 ? "In 1 hour" : `In ${hours} hours`
  return `In ${hours} hr ${minutes} min`
}

function classify(
  appt: NormalizedAppointment,
  nowMs: number,
): NextUpKind {
  const startMs = new Date(appt.start_at).getTime()
  const endMs = new Date(appt.end_at).getTime()
  if (endMs <= nowMs) return "overdue"
  if (startMs <= nowMs) return "current"
  return "future"
}

const KIND_RANK: Record<NextUpKind, number> = {
  overdue: 0,
  current: 1,
  future: 2,
}

export function deriveToday(params: {
  now: Date
  today: NormalizedAppointment[]
  upcomingWeek: NormalizedAppointment[]
  visitAppointmentIds: string[]
}): TodayDerivation {
  const { now, today, upcomingWeek, visitAppointmentIds } = params
  const nowMs = now.getTime()
  const todayKey = getTodayInKolkata(now)
  const nowMinutes = parseTimeToMinutes(getCurrentTimeInKolkata(now))
  const visitIds = new Set(visitAppointmentIds)

  const completed = today.filter((a) => a.status === "completed")
  const cancelled = today.filter((a) => a.status === "cancelled")
  const noShow = today.filter((a) => a.status === "no_show")
  const scheduled = today.filter((a) => a.status === "scheduled")

  const classified = scheduled
    .map((appointment) => ({ appointment, kind: classify(appointment, nowMs) }))
    .sort((a, b) => {
      const byKind = KIND_RANK[a.kind] - KIND_RANK[b.kind]
      return byKind !== 0 ? byKind : compareStartThenId(a.appointment, b.appointment)
    })

  const nextUpItems: NextUpItem[] = classified.map((entry, index) => {
    const { appointment, kind } = entry
    const startMs = new Date(appointment.start_at).getTime()
    const endMs = new Date(appointment.end_at).getTime()
    const startMinutes = parseTimeToMinutes(isoToKolkataParts(appointment.start_at).time24)
    const endMinutes = parseTimeToMinutes(isoToKolkataParts(appointment.end_at).time24)
    const durationMinutes = Math.max(0, Math.round((endMs - startMs) / 60_000))
    const featured = index === 0
    return {
      appointment,
      kind,
      featured,
      featuredLabel:
        kind === "overdue"
          ? "Needs attention"
          : kind === "current"
            ? "Scheduled now"
            : featured
              ? "Next appointment"
              : null,
      relativeLabel:
        kind === "overdue"
          ? formatOverdueLabel(nowMs - endMs)
          : kind === "current"
            ? "Scheduled now"
            : formatFutureLabel(startMs - nowMs),
      startLabel: formatMinutes12h(startMinutes),
      endLabel: formatMinutes12h(endMinutes),
      durationLabel:
        durationMinutes >= 60
          ? `${Math.floor(durationMinutes / 60)} hr ${durationMinutes % 60} min`
          : `${durationMinutes} min`,
    }
  })

  const overdue = classified
    .filter((e) => e.kind === "overdue")
    .map((e) => e.appointment)
  const current = classified
    .filter((e) => e.kind === "current")
    .map((e) => e.appointment)

  const completedWithoutVisit = completed.filter((a) => !visitIds.has(a.id))

  const activity = [...completed, ...cancelled, ...noShow].sort((a, b) => {
    const byStart = b.start_at.localeCompare(a.start_at)
    return byStart !== 0 ? byStart : b.id.localeCompare(a.id)
  })

  let emptyKind: TodayEmptyKind | null = null
  if (nextUpItems.length === 0) {
    if (today.length === 0) emptyKind = "clear"
    else if (completed.length > 0 && cancelled.length === 0 && noShow.length === 0)
      emptyKind = "completed"
    else if (completed.length === 0 && cancelled.length > 0 && noShow.length === 0)
      emptyKind = "cancelled"
    else emptyKind = "settled"
  }

  const futureSorted = upcomingWeek
    .filter((a) => a.status === "scheduled" && a.date > todayKey)
    .sort(compareStartThenId)
  const nextFuture = futureSorted[0] ?? null

  // When today has no actionable appointments, Next Up features the next
  // future appointment as its preview; exclude that exact appointment
  // from Upcoming Appointments so it is never shown twice.
  const featuredFutureId =
    nextUpItems.length === 0 ? (futureSorted[0]?.id ?? null) : null
  const upcomingPool = featuredFutureId
    ? futureSorted.filter((a) => a.id !== featuredFutureId)
    : futureSorted
  const hasMoreUpcoming = upcomingPool.length > 5

  const groupsMap = new Map<string, NormalizedAppointment[]>()
  for (const appt of upcomingPool.slice(0, 5)) {
    const list = groupsMap.get(appt.date) ?? []
    list.push(appt)
    groupsMap.set(appt.date, list)
  }
  const upcomingGroups: UpcomingGroup[] = [...groupsMap.entries()].map(
    ([date, items]) => ({ date, heading: formatUpcomingHeading(date, todayKey), items }),
  )

  return {
    todayKey,
    nowMinutes,
    total: today.length,
    completed: completed.length,
    cancelled: cancelled.length,
    noShow: noShow.length,
    remaining: scheduled.length,
    overdue,
    current,
    nextUpItems,
    completedWithoutVisit,
    activity,
    emptyKind,
    nextFuture,
    featuredFutureId,
    hasMoreUpcoming,
    upcomingGroups,
  }
}

export interface ClinicDateBlockParts {
  /** "Tue" */
  weekdayShort: string
  /** "15" */
  dayNumber: string
  /** "Dec" */
  monthShort: string
}

/** Calendar-block parts for a YYYY-MM-DD clinic date key. */
export function clinicDateBlockParts(dateKey: string): ClinicDateBlockParts {
  const [y, m, d] = dateKey.split("-").map(Number)
  const date = new Date(Date.UTC(y, m - 1, d, 12))
  const fmt = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", ...options }).format(date)
  return {
    weekdayShort: fmt({ weekday: "short" }),
    dayNumber: fmt({ day: "numeric" }),
    monthShort: fmt({ month: "short" }),
  }
}

/** Compact overview header label, e.g. "Mon, 14 Dec". */
export function formatShortClinicDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number)
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(Date.UTC(y, m - 1, d, 12)))
}

/** "Tomorrow · Tuesday, 15 December" / "Wednesday, 16 December". */
export function formatUpcomingHeading(dateKey: string, todayKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number)
  const base = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(Date.UTC(y, m - 1, d, 12)))
  return dateKey === addDaysToKey(todayKey, 1) ? `Tomorrow · ${base}` : base
}

function hashString(value: string): number {
  let hash = 5381
  for (let i = 0; i < value.length; i++) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0
  }
  return hash
}

function pickVariant(
  variants: string[],
  seed: string,
): string {
  return variants[hashString(seed) % variants.length]
}

function appointmentsWord(count: number): string {
  return count === 1 ? "appointment" : "appointments"
}

function apptTimeLabel(appt: NormalizedAppointment): string {
  return formatMinutes12h(
    parseTimeToMinutes(isoToKolkataParts(appt.start_at).time24),
  )
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

const DOCTOR_DESIGNATION =
  /\b(dr\.?|doctor|dentist|bds|mds|mbbs|dental surgeon|oral surgeon|orthodontist|endodontist|periodontist|prosthodontist|maxillofacial|physician|surgeon|specialist)\b/i

/**
 * Personal display name for the greeting: first given name, with a "Dr."
 * honorific only when the stored name already carries one or the
 * designation clearly indicates a doctor/dentist. Never duplicates the
 * honorific and never addresses other staff as doctors.
 */
export function clinicDisplayName(
  fullName: string | null | undefined,
  designation: string | null | undefined,
): string | null {
  const trimmed = (fullName ?? "").trim()
  if (!trimmed) return null
  const honorific = trimmed.match(/^(dr\.?|doctor|mr\.?|mrs\.?|ms\.?|miss)\s+/i)
  const hadDoctorHonorific = honorific
    ? /^(dr\.?|doctor)$/i.test(honorific[1])
    : false
  const rest = honorific ? trimmed.slice(honorific[0].length) : trimmed
  const firstName = rest.split(/\s+/).filter(Boolean)[0]?.replace(/[.,]+$/, "")
  if (!firstName) return null
  const designationText = (designation ?? "").trim()
  const isDoctor =
    hadDoctorHonorific || DOCTOR_DESIGNATION.test(designationText)
  return isDoctor ? `Dr. ${firstName}` : firstName
}

export type GreetingIconKind = "sunrise" | "sun" | "sunset" | "moon"

export interface GreetingResult {
  greeting: string
  displayName: string | null
  briefing: string
  /** Stable category used to key the greeting transition animation. */
  category: string
  /** Time-of-day icon for the greeting, derived from clinic-local time. */
  iconKind: GreetingIconKind
  dateLabel: string
  timeLabel: string
}

function greetingIconKind(nowMinutes: number): GreetingIconKind {
  if (nowMinutes < 5 * 60) return "moon"
  if (nowMinutes < 8 * 60) return "sunrise"
  if (nowMinutes < 17 * 60) return "sun"
  if (nowMinutes < 21 * 60) return "sunset"
  return "moon"
}

function greetingWord(nowMinutes: number): string {
  if (nowMinutes < 5 * 60) return "Welcome back"
  if (nowMinutes < 12 * 60) return "Good morning"
  if (nowMinutes < 17 * 60) return "Good afternoon"
  if (nowMinutes < 21 * 60) return "Good evening"
  return "Welcome back"
}

const BUSY_REMAINING_THRESHOLD = 5
const APPROACHING_WINDOW_MINUTES = 30

export function buildGreeting(params: {
  now: Date
  derived: TodayDerivation
  userId: string | null
  fullName: string | null | undefined
  designation: string | null | undefined
  /** Clinic hours from settings; defaults preserve deployment hours. */
  openingMinutes?: number
  closingMinutes?: number
}): GreetingResult {
  const { now, derived, userId, fullName, designation } = params
  const openingMinutes = params.openingMinutes ?? OPD_START_HOUR * 60
  const closingMinutes = params.closingMinutes ?? OPD_END_HOUR * 60
  const displayName = clinicDisplayName(fullName, designation)
  const nowMinutes = derived.nowMinutes
  const seedBase = `${userId ?? displayName ?? "clinic"}|${derived.todayKey}`
  const pick = (category: string, variants: string[]) =>
    pickVariant(variants, `${seedBase}|${category}`)

  const nextFuture = derived.nextFuture
  // Next Up already features the next future appointment prominently, so
  // the greeting only acknowledges it in passing when it is tomorrow —
  // never repeating the full appointment details shown below.
  const nextFuturePhrase =
    nextFuture && nextFuture.date === addDaysToKey(derived.todayKey, 1)
      ? " You're ready for tomorrow."
      : ""

  let category = "remaining"
  let briefing = ""

  if (derived.overdue.length > 0) {
    category = "overdue"
    const n = derived.overdue.length
    briefing = pick(
      category,
      n === 1
        ? [
            "One appointment needs your attention before you continue.",
            "A scheduled appointment is past its scheduled end. Please review it when you're ready.",
          ]
        : [
            `${n} appointments need your attention before you continue.`,
            `${n} appointments are past their scheduled end. Resolve them when you're ready.`,
          ],
    )
  } else if (derived.completedWithoutVisit.length > 0) {
    // Documentation outstanding outranks cheerful completion messaging:
    // a completed appointment without a visit record is unfinished work.
    category = "documentation-outstanding"
    const n = derived.completedWithoutVisit.length
    if (derived.remaining === 0) {
      briefing = pick(
        category,
        n === 1
          ? [
              "Today's appointments are complete, with one visit record still pending.",
              "Today's work is done, but one visit record is still outstanding.",
            ]
          : [
              `Today's appointments are complete, with ${n} visit records still pending.`,
              `Today's work is done, but ${n} visit records are still outstanding.`,
            ],
      )
    } else {
      const opening = pick(
        category,
        n === 1
          ? [
              "One completed visit still needs its record.",
              "A completed appointment is still waiting for its visit record.",
            ]
          : [
              `${n} completed visits still need their records.`,
              `${n} completed appointments are still waiting for visit records.`,
            ],
      )
      briefing = `${opening} You have ${derived.remaining} ${appointmentsWord(derived.remaining)} remaining today.`
    }
  } else if (derived.current.length > 0) {
    category = "scheduled-now"
    const first = derived.current[0]
    const opening = pick(category, [
      `Your ${apptTimeLabel(first)} appointment is scheduled for now.`,
      `There's an appointment scheduled for now, starting at ${apptTimeLabel(first)}.`,
    ])
    briefing =
      derived.remaining > 1
        ? `${opening} You have ${derived.remaining} ${appointmentsWord(derived.remaining)} remaining today.`
        : opening
  } else if (derived.total === 0) {
    category = "clear-schedule"
    const opening = pick(category, [
      "A quieter day ahead. Your schedule is clear for now.",
      "Nothing is booked today. You're ready for any walk-ins.",
    ])
    briefing = opening + nextFuturePhrase
  } else if (derived.remaining === 0) {
    if (nowMinutes >= closingMinutes) {
      category = "winding-down"
      const standing =
        derived.completed > 0
          ? `${derived.completed} of ${derived.total} ${appointmentsWord(derived.total)} completed today.`
          : "Here's where things stand."
      briefing = pick(category, [
        `The clinic day is winding down. ${standing}`,
        `That's the end of clinic hours for today. ${standing}`,
      ])
    } else if (
      derived.completed > 0 &&
      derived.cancelled === 0 &&
      derived.noShow === 0
    ) {
      category = "all-completed"
      const opening = pick(category, [
        "That's a wrap for today.",
        "All done for today.",
      ])
      briefing = opening + nextFuturePhrase
    } else if (
      derived.completed === 0 &&
      derived.cancelled > 0 &&
      derived.noShow === 0
    ) {
      category = "all-cancelled"
      briefing =
        pick(category, [
          "Today's scheduled appointments have been cancelled.",
          "No appointments remain today — today's appointments were cancelled.",
        ]) + nextFuturePhrase
    } else if (derived.completed === 0 && derived.noShow > 0) {
      category = "all-no-show"
      briefing =
        pick(category, [
          "Today's appointments were marked no-show.",
          "No appointments remain today — today's appointments were marked no-show.",
        ]) + nextFuturePhrase
    } else {
      category = "all-caught-up"
      const parts: string[] = []
      if (derived.completed > 0)
        parts.push(`${derived.completed} completed`)
      if (derived.cancelled > 0) parts.push(`${derived.cancelled} cancelled`)
      if (derived.noShow > 0) parts.push(`${derived.noShow} no-show`)
      briefing =
        pick(category, [
          `You're all caught up for today — ${parts.join(", ")}.`,
          `Nothing remains on today's schedule — ${parts.join(", ")}.`,
        ]) + nextFuturePhrase
    }
  } else {
    const featured = derived.nextUpItems[0]
    const featuredAppt = featured?.appointment ?? null
    const minutesUntil = featuredAppt
      ? Math.floor((new Date(featuredAppt.start_at).getTime() - now.getTime()) / 60_000)
      : null

    if (derived.remaining >= BUSY_REMAINING_THRESHOLD) {
      category = "busy-day"
      briefing = pick(category, [
        `You have a full schedule today, with ${derived.remaining} appointments remaining.`,
        `A full schedule today — ${derived.remaining} appointments still to come.`,
      ])
    } else if (
      minutesUntil !== null &&
      minutesUntil >= 0 &&
      minutesUntil <= APPROACHING_WINDOW_MINUTES
    ) {
      category = "approaching"
      const opening = pick(category, [
        `Your next appointment is in ${minutesUntil} ${minutesUntil === 1 ? "minute" : "minutes"}.`,
        `Your next appointment starts in ${minutesUntil} ${minutesUntil === 1 ? "minute" : "minutes"}.`,
      ])
      briefing =
        derived.remaining > 1
          ? `${opening} You have ${derived.remaining} appointments remaining today.`
          : opening
    } else if (nowMinutes < openingMinutes && featuredAppt) {
      category = "first-later"
      briefing = pick(category, [
        `A fresh start to the day. Your first appointment is at ${apptTimeLabel(featuredAppt)}.`,
        `A clear start to the day. Your first appointment is scheduled for ${apptTimeLabel(featuredAppt)}.`,
      ])
    } else if (derived.remaining === 1) {
      category = "one-remaining"
      briefing = pick(category, [
        "Just one more appointment on today's schedule.",
        featuredAppt
          ? `Only one appointment remains today — scheduled for ${apptTimeLabel(featuredAppt)}.`
          : "Only one appointment remains today.",
      ])
    } else {
      category = "multiple-remaining"
      const opening = pick(category, [
        `You have ${derived.remaining} ${appointmentsWord(derived.remaining)} remaining today.`,
        `${derived.remaining} ${appointmentsWord(derived.remaining)} still to come today.`,
      ])
      briefing =
        featuredAppt && featured
          ? `${opening} Your next appointment is at ${apptTimeLabel(featuredAppt)} (${lowerFirst(featured.relativeLabel)}).`
          : opening
    }
  }

  const dateLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: CLINIC_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now)

  return {
    greeting: greetingWord(nowMinutes),
    displayName,
    briefing,
    category,
    iconKind: greetingIconKind(nowMinutes),
    dateLabel,
    timeLabel: formatMinutes12h(nowMinutes),
  }
}
