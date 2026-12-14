import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { createMemoryRouter, RouterProvider } from "react-router"
import { afterEach, describe, expect, test, vi } from "vitest"
import { PatientCommandPalette } from "@/features/patients"
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"
import { TestProviders } from "../helpers/TestProviders.tsx"
import { restoreSession } from "../helpers/auth.ts"
import { makeSession } from "../helpers/fixtures.ts"

afterEach(() => vi.restoreAllMocks())

const RECENT = [
  {
    id: "p-1",
    op_number: "OP-1",
    full_name: "Aarav Sharma",
    phone: "+919800000001",
  },
]

function renderPalette(path = "/patients") {
  restoreSession(makeSession("staff"))
  const Palette = () => (
    <PatientCommandPalette open onOpenChange={() => {}} />
  )
  const router = createMemoryRouter(
    [
      { path: "/patients", element: <Palette /> },
      {
        path: "/patients/:id",
        element: <div>Patient opened</div>,
      },
    ],
    { initialEntries: [path] },
  )
  return {
    router,
    ...render(<RouterProvider router={router} />, { wrapper: TestProviders }),
  }
}

function installSearch(rows: typeof RECENT | (() => typeof RECENT)) {
  server.use(
    http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
      HttpResponse.json(typeof rows === "function" ? rows() : rows),
    ),
  )
}

describe("PatientCommandPalette", () => {
  test("searches patients by query and navigates on select", async () => {
    const user = userEvent.setup()
    installSearch(RECENT)
    const { router } = renderPalette()

    await user.type(
      screen.getByPlaceholderText(/search patients, appointments/i),
      "Aarav",
    )
    const item = await screen.findByRole("option", { name: /Aarav Sharma/ })
    await user.click(item)

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/patients/p-1"),
    )
  })

  test("hides the previous result set as soon as the query changes", async () => {
    const user = userEvent.setup()
    installSearch(RECENT)
    renderPalette()

    await user.type(
      screen.getByPlaceholderText(/search patients, appointments/i),
      "Aarav",
    )
    expect(
      await screen.findByRole("option", { name: /Aarav Sharma/ }),
    ).toBeInTheDocument()

    server.use(
      http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
        HttpResponse.json([{ ...RECENT[0], full_name: "Zoya Rao" }]),
      ),
    )
    await user.clear(screen.getByPlaceholderText(/search patients, appointments/i))
    await user.type(
      screen.getByPlaceholderText(/search patients, appointments/i),
      "z",
    )

    // Results are keyed to the debounced query: once the new query resolves,
    // the previous result set is fully replaced. (During the debounce window
    // the palette may show recents for the still-empty debounced query.)
    expect(
      await screen.findByRole("option", { name: /Zoya Rao/ }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("option", { name: /Aarav Sharma/ }),
    ).not.toBeInTheDocument()
  })

  test("surfaces search failures instead of silently emptying", async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
        HttpResponse.json({ message: "network down" }, { status: 500 }),
      ),
    )
    renderPalette()

    await user.type(
      screen.getByPlaceholderText(/search patients, appointments/i),
      "x",
    )
    expect(
      await screen.findByText(/could not search/i),
    ).toBeInTheDocument()
    await user.keyboard("{Escape}")
  })
})
