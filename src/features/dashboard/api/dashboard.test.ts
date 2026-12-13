import { describe, expect, test } from "vitest"
import { getTodayInKolkata, kolkataDateTimeToIso } from "@/shared/lib/date"
import { assembleDashboardSnapshot, UPCOMING_DISPLAY_LIMIT } from "./dashboard"
type DashboardAppointmentRow = Parameters<typeof assembleDashboardSnapshot>[0]["todayRows"][number]

function makeRow(overrides: Partial<DashboardAppointmentRow> = {}): DashboardAppointmentRow {
  return {
    id: "appt-1",
    patient_id: "patient-1",
    start_at: "2026-12-10T10:00:00+05:30",
    end_at: "2026-12-10T10:30:00+05:30",
    status: "scheduled",
    reason: "Checkup",
    notes: null,
    updated_at: "2026-12-10T10:00:00+05:30",
    invitation_status: "not_sent",
    invitation_sent_at: null,
    invitation_error: null,
    patients: { full_name: "Test Patient", op_number: "OP-001", email: null },
    ...overrides,
  }
}

describe("assembleDashboardSnapshot", () => {
  test("today includes appointments of all statuses", () => {
    const todayRows = [
      makeRow({ id: "a1", status: "scheduled" }),
      makeRow({ id: "a2", status: "completed" }),
      makeRow({ id: "a3", status: "cancelled" }),
      makeRow({ id: "a4", status: "no_show" }),
    ]

    const snapshot = assembleDashboardSnapshot({
      todayRows,
      upcomingRows: [],
      activePatients: 0,
      registeredThisWeek: 0,
      recentRegistrations: [],
      pendingAccess: null,
      pendingAccessCount: 0,
    })

    expect(snapshot.today).toHaveLength(4)
    expect(snapshot.today.map((a) => a.status)).toEqual([
      "scheduled",
      "completed",
      "cancelled",
      "no_show",
    ])
  })

  test("upcoming filters to scheduled status only", () => {
    const upcomingRows = [
      makeRow({ id: "u1", status: "scheduled" }),
      makeRow({ id: "u2", status: "completed" }),
      makeRow({ id: "u3", status: "scheduled" }),
      makeRow({ id: "u4", status: "cancelled" }),
    ]

    const snapshot = assembleDashboardSnapshot({
      todayRows: [],
      upcomingRows,
      activePatients: 0,
      registeredThisWeek: 0,
      recentRegistrations: [],
      pendingAccess: null,
      pendingAccessCount: 0,
    })

    expect(snapshot.upcomingCount).toBe(2)
    expect(snapshot.upcoming).toHaveLength(2)
    expect(snapshot.upcoming.every((a) => a.status === "scheduled")).toBe(true)
  })

  test("upcoming display is limited but count reflects total", () => {
    const upcomingRows = Array.from({ length: 8 }, (_, i) =>
      makeRow({ id: `u${i}`, status: "scheduled" })
    )

    const snapshot = assembleDashboardSnapshot({
      todayRows: [],
      upcomingRows,
      activePatients: 0,
      registeredThisWeek: 0,
      recentRegistrations: [],
      pendingAccess: null,
      pendingAccessCount: 0,
    })

    expect(snapshot.upcomingCount).toBe(8)
    expect(snapshot.upcoming).toHaveLength(UPCOMING_DISPLAY_LIMIT)
  })

  test("pending access is null when not included", () => {
    const snapshot = assembleDashboardSnapshot({
      todayRows: [],
      upcomingRows: [],
      activePatients: 10,
      registeredThisWeek: 3,
      recentRegistrations: [],
      pendingAccess: null,
      pendingAccessCount: 0,
    })

    expect(snapshot.pendingAccess).toBeNull()
    expect(snapshot.pendingAccessCount).toBe(0)
  })

  test("metrics pass through correctly", () => {
    const snapshot = assembleDashboardSnapshot({
      todayRows: [makeRow()],
      upcomingRows: [],
      activePatients: 42,
      registeredThisWeek: 7,
      recentRegistrations: [
        { id: "p1", full_name: "A", op_number: "OP-1", created_at: "2026-12-10" },
      ],
      pendingAccess: [],
      pendingAccessCount: 2,
    })

    expect(snapshot.activePatients).toBe(42)
    expect(snapshot.registeredThisWeek).toBe(7)
    expect(snapshot.recentRegistrations).toHaveLength(1)
    expect(snapshot.pendingAccessCount).toBe(2)
  })
})

describe("dashboard date boundary calculations", () => {
  test("today range spans midnight to midnight in Asia/Kolkata", () => {
    const todayKey = getTodayInKolkata()
    const todayStart = kolkataDateTimeToIso(todayKey, "00:00")
    const tomorrowStart = kolkataDateTimeToIso(
      addDaysToKey(todayKey, 1),
      "00:00"
    )

    expect(todayStart).toMatch(/\d{4}-\d{2}-\d{2}T00:00:00\+05:30/)
    expect(tomorrowStart).toMatch(/\d{4}-\d{2}-\d{2}T00:00:00\+05:30/)
    expect(todayStart < tomorrowStart).toBe(true)
  })

  test("upcoming range starts at tomorrow midnight and ends 8 days out", () => {
    const todayKey = getTodayInKolkata()
    const tomorrowStart = kolkataDateTimeToIso(
      addDaysToKey(todayKey, 1),
      "00:00"
    )
    const weekEnd = kolkataDateTimeToIso(addDaysToKey(todayKey, 8), "00:00")

    expect(tomorrowStart < weekEnd).toBe(true)
  })

  test("registered-this-week range spans 7 days back from today", () => {
    const todayKey = getTodayInKolkata()
    const weekStart = kolkataDateTimeToIso(addDaysToKey(todayKey, -7), "00:00")
    const todayStart = kolkataDateTimeToIso(todayKey, "00:00")

    expect(weekStart < todayStart).toBe(true)
  })

  test("addDaysToKey handles month boundaries correctly", () => {
    expect(addDaysToKey("2026-01-31", 1)).toBe("2026-02-01")
  })

  test("addDaysToKey handles year boundaries correctly", () => {
    expect(addDaysToKey("2026-12-31", 1)).toBe("2027-01-01")
  })

  test("addDaysToKey handles negative offsets", () => {
    expect(addDaysToKey("2026-03-01", -1)).toBe("2026-02-28")
  })

  test("addDaysToKey handles leap year", () => {
    expect(addDaysToKey("2028-02-28", 1)).toBe("2028-02-29")
  })
})

function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10)
}
