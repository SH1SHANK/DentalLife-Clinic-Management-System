import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, test, vi } from "vitest"
import { ShellLayout } from "@/app/layout/ShellLayout"
import { App } from "@/app/App"
import { router } from "@/app/router"
import { restoreSession } from "../helpers/auth"
import { PatientsPage } from "@/features/patients/pages/PatientsPage"
import { SYNTHETIC_PATIENT } from "../helpers/fixtures.ts"
import { renderWithMemoryRouter } from "../helpers/render.tsx"
import { EMPTY_DASHBOARD, TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"

function renderInShell(path: string, element: React.ReactElement) {
  return renderWithMemoryRouter(
    [
      {
        element: (
          <ShellLayout
            userEmail="staff@dentallife.test"
            userRole="staff"
            onSignOut={vi.fn()}
          />
        ),
        children: [{ path, element }],
      },
    ],
    [path],
  )
}

afterEach(() => vi.restoreAllMocks())

describe("DashboardPage & PatientsPage integration (MSW)", () => {
  test("DashboardPage handles error -> retry -> empty state", async () => {
    const user = userEvent.setup()
    // 11.7: reads auto-retry twice on 5xx; fail through automatic retries so
    // the manual Try again path is what recovers.
    let failures = 0

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/get_dashboard_snapshot`, () => {
        if (failures < 3) {
          failures++
          return HttpResponse.json(
            { message: "Temporary database timeout" },
            { status: 500 },
          )
        }
        return HttpResponse.json(EMPTY_DASHBOARD)
      }),
    )

    restoreSession()
    await router.navigate("/", { replace: true })
    render(<App />)

    // Error state surfaces only after bounded automatic retries exhaust;
    // wait on the condition with room for slow coverage runs.
    expect(
      await screen.findByText(/could not load the overview/i, {}, { timeout: 15_000 }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /try again/i }))

    await waitFor(
      () => {
        expect(
          screen.queryByText(/could not load the overview/i),
        ).not.toBeInTheDocument()
      },
      { timeout: 15_000 },
    )
  })

  test("PatientsPage renders patients from MSW and supports error retry", async () => {
    const user = userEvent.setup()
    let failures = 0

    server.use(
      http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () => {
        if (failures < 1) {
          failures++
          return HttpResponse.json({ message: "Network error" }, { status: 500 })
        }
        return HttpResponse.json([SYNTHETIC_PATIENT])
      }),
    )

    renderInShell("/patients", <PatientsPage />)

    await waitFor(() => {
      expect(screen.getAllByText(/could not load patients/i).length).toBeGreaterThan(0)
    })

    await user.click(screen.getByRole("button", { name: /^retry$/i }))

    expect(
      await screen.findByRole("link", { name: "Lakshmi Srinivasan" }),
    ).toBeInTheDocument()
    expect(screen.getAllByText("OP-2026-0501").length).toBeGreaterThan(0)
  })

  test("DashboardPage displays correct metrics with mocked data", async () => {
    const mockAppointments = [
      {
        id: "appt-1",
        patient_id: "patient-1",
        start_at: "2026-12-10T10:00:00+05:30",
        end_at: "2026-12-10T10:30:00+05:30",
        status: "scheduled",
        reason: "Checkup",
        notes: null,
        google_sync_status: null,
        google_synced_at: null,
        google_sync_error: null,
        patients: { full_name: "John Doe", op_number: "OP-001", email: null },
      },
    ]

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/get_dashboard_snapshot`, async ({ request }) => {
        expect(await request.json()).toMatchObject({ p_include_access_requests: false })
        return HttpResponse.json({ ...EMPTY_DASHBOARD, todayRows: mockAppointments, activePatients: 14 })
      }),
    )

    restoreSession()
    await router.navigate("/", { replace: true })
    render(<App />)

    // Verify today's appointments section is displayed
    await waitFor(() => {
      expect(screen.getAllByText(/today's appointments/i).length).toBeGreaterThan(0)
    })

    // Verify upcoming appointments section exists
    expect(screen.getAllByText(/upcoming/i).length).toBeGreaterThan(0)
    
    // Verify active patients metric is displayed
    expect(screen.getAllByText(/active patients/i).length).toBeGreaterThan(0)
    expect(screen.getByText("14")).toBeInTheDocument()
  })

  test("DashboardPage uses server totals and recent active registrations", async () => {
    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/get_dashboard_snapshot`, () =>
        HttpResponse.json({ ...EMPTY_DASHBOARD, activePatients: 20, recentRegistrations: [SYNTHETIC_PATIENT] }),
      ),
    )

    restoreSession()
    await router.navigate("/", { replace: true })
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText(/active patients/i)).toBeInTheDocument()
    })
    expect(screen.getByText("20")).toBeInTheDocument()
    expect(screen.getByText(SYNTHETIC_PATIENT.full_name)).toBeInTheDocument()
  })

  test("DashboardPage filters upcoming appointments by scheduled status", async () => {
    const mockAppointments = [
      {
        id: "appt-scheduled",
        patient_id: "patient-1",
        start_at: "2026-12-11T10:00:00+05:30",
        end_at: "2026-12-11T10:30:00+05:30",
        status: "scheduled",
        reason: "Scheduled",
        notes: null,
        google_sync_status: null,
        google_synced_at: null,
        google_sync_error: null,
        patients: { full_name: "Scheduled Patient", op_number: "OP-001", email: null },
      },
      {
        id: "appt-completed",
        patient_id: "patient-2",
        start_at: "2026-12-11T14:00:00+05:30",
        end_at: "2026-12-11T14:30:00+05:30",
        status: "completed",
        reason: "Completed",
        notes: null,
        google_sync_status: null,
        google_synced_at: null,
        google_sync_error: null,
        patients: { full_name: "Completed Patient", op_number: "OP-002", email: null },
      },
    ]

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/get_dashboard_snapshot`, () =>
        HttpResponse.json({ ...EMPTY_DASHBOARD, upcomingRows: mockAppointments, upcomingCount: 1 }),
      ),
    )

    restoreSession()
    await router.navigate("/", { replace: true })
    render(<App />)

    await waitFor(() => {
      expect(screen.getAllByText(/upcoming/i).length).toBeGreaterThan(0)
    })

    expect(screen.getAllByText("Scheduled Patient").length).toBeGreaterThan(0)
    expect(screen.queryByText("Completed Patient")).not.toBeInTheDocument()
  })
})
