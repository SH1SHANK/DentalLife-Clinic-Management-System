import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { createMemoryRouter, RouterProvider } from "react-router"
import { afterEach, describe, expect, test, vi } from "vitest"
import { PatientCommandPalette } from "@/features/patients"
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"
import { TestProviders } from "../helpers/TestProviders.tsx"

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
  test("lists recent patients for an empty query and navigates on select", async () => {
    const user = userEvent.setup()
    installSearch(RECENT)
    const { router } = renderPalette()

    const item = await screen.findByText("Aarav Sharma")
    await user.click(item)

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/patients/p-1"),
    )
  })

  test("hides the previous result set as soon as the query changes", async () => {
    const user = userEvent.setup()
    installSearch(RECENT)
    server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/search_active_patients`, async ({ request }) => {
      expect(await request.json()).toEqual({ p_name_pattern: "%z%", p_code_pattern: "%z%", p_limit: 12 })
      return HttpResponse.json([{ ...RECENT[0], full_name: "Zoya Rao" }])
    }))
    renderPalette()

    expect(await screen.findByText("Aarav Sharma")).toBeInTheDocument()

    await user.type(
      screen.getByPlaceholderText(/search patients by name/i),
      "z",
    )

    // The old rows are keyed to the previous query and must disappear at once,
    // before the debounced request resolves.
    expect(screen.queryByText("Aarav Sharma")).not.toBeInTheDocument()
    expect(await screen.findByText("Zoya Rao")).toBeInTheDocument()
  })

  test("surfaces search failures instead of silently emptying", async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
        HttpResponse.json({ message: "network down" }, { status: 500 }),
      ),
    )
    renderPalette()

    expect(
      await screen.findByText(/could not search patients/i),
    ).toBeInTheDocument()
    await user.keyboard("{Escape}")
  })
})
