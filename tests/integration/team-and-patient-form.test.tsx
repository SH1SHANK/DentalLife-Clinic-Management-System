import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { describe, expect, test, vi } from "vitest"
import { ShellLayout } from "@/app/layout/ShellLayout"
import { PatientFormPage } from "@/features/patients/pages/PatientFormPage"
import { TeamPage } from "@/features/team/pages/TeamPage"
import { renderWithMemoryRouter } from "../helpers/render.tsx"
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"

function renderAdminTeam() {
  return renderWithMemoryRouter(
    [
      {
        element: (
          <ShellLayout
            userEmail="admin@dentallife.test"
            userFullName="Dr. Admin"
            userRole="admin"
            onSignOut={vi.fn()}
          />
        ),
        children: [{ path: "/team", element: <TeamPage currentUserRole="admin" /> }],
      },
    ],
    ["/team"],
  )
}

function renderNewPatientForm() {
  return renderWithMemoryRouter(
    [
      {
        element: (
          <ShellLayout
            userEmail="staff@dentallife.test"
            userFullName="Dr. Asha Rao"
            userRole="staff"
            onSignOut={vi.fn()}
          />
        ),
        children: [
          { path: "/patients/new", element: <PatientFormPage /> },
          { path: "/patients", element: <div>Patients List</div> },
        ],
      },
    ],
    ["/patients/new"],
  )
}

describe("TeamPage & PatientFormPage integration (MSW)", () => {
  test("TeamPage loads members and pending access requests, and handles error/retry", async () => {
    const user = userEvent.setup()
    let failOnce = true

    server.use(
      http.get(`${TEST_SUPABASE_URL}/functions/v1/list-access-requests`, () => {
        if (failOnce) {
          failOnce = false
          return HttpResponse.json({ message: "Load failed" }, { status: 500 })
        }
        return HttpResponse.json({
          requests: [
            {
              id: "req-1",
              full_name: "Dr. Karthik",
              email: "karthik@example.com",
              designation: "Endodontist",
              status: "pending",
              requested_at: "2026-12-09T05:00:00.000Z",
              reviewed_at: null,
              rejection_reason: null,
            },
          ],
        })
      }),
      http.get(`${TEST_SUPABASE_URL}/functions/v1/manage-staff`, () =>
        HttpResponse.json({
          members: [
            {
              id: "u-1",
              full_name: "Dr. Asha Rao",
              email: "asha@dentallife.test",
              designation: "Dentist",
              phone: null,
              role: "staff",
              status: "active",
              last_login_at: null,
              created_at: "2026-12-09T00:00:00.000Z",
            },
          ],
        }),
      ),
    )

    renderAdminTeam()

    expect(
      await screen.findByText(/could not load team and access request data/i),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /refresh/i }))

    expect(await screen.findByText("Dr. Asha Rao")).toBeInTheDocument()
    expect(screen.getByText("Dr. Karthik")).toBeInTheDocument()
  })

  test("PatientFormPage validates required fields and shows accessible error summary", async () => {
    const user = userEvent.setup()
    renderNewPatientForm()

    const saveBtn = await screen.findByRole("button", { name: /save patient/i })
    await user.click(saveBtn)

    await waitFor(() => {
      expect(screen.getAllByRole("alert").length).toBeGreaterThan(0)
    })
  })
})
