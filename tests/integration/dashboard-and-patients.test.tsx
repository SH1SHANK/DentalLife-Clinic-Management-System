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
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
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
    let failOnce = true

    server.use(
      http.get(`${TEST_SUPABASE_URL}/rest/v1/appointments`, () => {
        if (failOnce) {
          failOnce = false
          return HttpResponse.json(
            { message: "Temporary database timeout" },
            { status: 500 },
          )
        }
        return HttpResponse.json([])
      }),
      http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
        HttpResponse.json([]),
      ),
      http.get(`${TEST_SUPABASE_URL}/rest/v1/treatments`, () =>
        HttpResponse.json([]),
      ),
    )

    restoreSession()
    await router.navigate("/", { replace: true })
    render(<App />)

    expect(
      await screen.findByText(/could not load the overview/i),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /try again/i }))

    await waitFor(() => {
      expect(
        screen.queryByText(/could not load the overview/i),
      ).not.toBeInTheDocument()
    })
  })

  test("PatientsPage renders patients from MSW and supports error retry", async () => {
    const user = userEvent.setup()
    let failOnce = true

    server.use(
      http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () => {
        if (failOnce) {
          failOnce = false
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
})
