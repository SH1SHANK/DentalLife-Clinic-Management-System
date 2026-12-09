import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, test, vi } from "vitest"
import { App } from "@/app/App"
import { router } from "@/app/router"
import { render } from "@testing-library/react"
import { deferred, restoreSession } from "../helpers/auth"
import { makeClinicAccess, makeSession } from "../helpers/fixtures"
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"

afterEach(() => vi.restoreAllMocks())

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

    restoreSession(makeSession("admin"))
    server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, () =>
      HttpResponse.json([makeClinicAccess({ role: "admin" })]),
    ))
    await router.navigate("/team", { replace: true })
    render(<App />)

    expect(
      await screen.findByText(/could not load team and access request data/i),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /refresh/i }))

    expect(await screen.findByRole("cell", { name: "Dr. Asha Rao" })).toBeInTheDocument()
    expect(screen.getByText("Dr. Karthik")).toBeInTheDocument()
  })

  test("PatientFormPage validates required fields and shows accessible error summary", async () => {
    const user = userEvent.setup()
    restoreSession()
    await router.navigate("/patients/new", { replace: true })
    render(<App />)

    const saveBtn = await screen.findByRole("button", { name: /save patient/i })
    await user.click(saveBtn)

    await waitFor(() => {
      expect(screen.getAllByRole("alert").length).toBeGreaterThan(0)
    })
  })
})

test("pending request approval prevents duplicate submission and refreshes the directory", async () => {
  const user = userEvent.setup()
  const release = deferred()
  const started = deferred()
  let calls = 0
  let status = "pending"
  server.use(
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, () =>
      HttpResponse.json([makeClinicAccess({ role: "admin" })]),
    ),
    http.get(`${TEST_SUPABASE_URL}/functions/v1/list-access-requests`, () =>
      HttpResponse.json({ requests: [{
        id: "req-approval",
        full_name: "Synthetic Queue Applicant",
        email: "queue@example.com",
        status,
        requested_at: "2026-12-09T05:00:00.000Z",
      }] }),
    ),
    http.post(`${TEST_SUPABASE_URL}/functions/v1/approve-access-request`, async ({ request }) => {
      calls++
      expect(await request.json()).toEqual({ request_id: "req-approval" })
      started.resolve()
      await release.promise
      status = "approved"
      return HttpResponse.json({ approved: true })
    }),
  )
  restoreSession(makeSession("admin"))
  await router.navigate("/team", { replace: true })
  render(<App />)

  await user.click(await screen.findByRole("button", { name: /^Approve$/ }))
  await user.click(screen.getByRole("button", { name: "Approve & Invite" }))
  await started.promise
  const working = screen.getByRole("button", { name: "Working..." })
  expect(working).toBeDisabled()
  await user.click(working)
  expect(calls).toBe(1)
  release.resolve()
  expect(await screen.findByRole("heading", { name: "Reviewed requests" })).toBeInTheDocument()
  expect(screen.getByText("Synthetic Queue Applicant")).toBeInTheDocument()
})
