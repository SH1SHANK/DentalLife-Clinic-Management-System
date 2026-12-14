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
  test("TeamPage loads members and pending access requests, and handles error/retry", { timeout: 20_000 }, async () => {
    const user = userEvent.setup()
    // Fail staff reads until released: the shell header also queries staff,
    // so a one-shot failure would race whichever query lands first.
    let failStaff = true

    server.use(
      http.get(`${TEST_SUPABASE_URL}/rest/v1/staff`, () => {
        if (failStaff) {
          return HttpResponse.json({ message: "Load failed" }, { status: 500 })
        }
        return HttpResponse.json([
          {
            id: "u-1",
            full_name: "Dr. Asha Rao",
            email: "asha@dentallife.test",
            designation: "Dentist",
            phone: null,
            role: "staff",
            status: "active",
            joined_at: "2026-12-09T00:00:00.000Z",
            last_login_at: null,
          },
        ])
      }),
      http.get(`${TEST_SUPABASE_URL}/rest/v1/access_requests`, () =>
        HttpResponse.json([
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
        ]),
      ),
    )

    restoreSession(makeSession("admin"))
    server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
      HttpResponse.json([makeClinicAccess({ role: "admin" })]),
    ))
    await router.navigate("/team", { replace: true })
    render(<App />)

    expect(
      await screen.findByText(/could not load team and access request data/i, {}, { timeout: 10_000 }),
    ).toBeInTheDocument()

    failStaff = false
    await user.click(screen.getByRole("button", { name: /retry/i }))

    expect((await screen.findAllByText("Dr. Asha Rao")).length).toBeGreaterThan(0)
    await user.click(screen.getByRole("tab", { name: /requests/i }))
    expect(await screen.findByText("Dr. Karthik")).toBeInTheDocument()
  })

  test("PatientFormPage validates required fields and shows accessible error summary", { timeout: 20_000 }, async () => {
    const user = userEvent.setup()
    restoreSession()
    await router.navigate("/patients/new", { replace: true })
    render(<App />)

    const saveBtn = await screen.findByRole("button", { name: /register patient/i }, { timeout: 10_000 })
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
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
      HttpResponse.json([makeClinicAccess({ role: "admin" })]),
    ),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/staff`, () => HttpResponse.json([])),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/access_requests`, () =>
      HttpResponse.json([{
        id: "req-approval",
        full_name: "Synthetic Queue Applicant",
        email: "queue@example.com",
        designation: null,
        status,
        requested_at: "2026-12-09T05:00:00.000Z",
        reviewed_at: null,
      }]),
    ),
    http.post(`${TEST_SUPABASE_URL}/functions/v1/clinic-invitations`, async ({ request }) => {
      calls++
      expect(await request.json()).toMatchObject({ action: "create", access_request_id: "req-approval", role: "staff" })
      started.resolve()
      await release.promise
      status = "approved"
      return HttpResponse.json({
        outcome: "created",
        delivery: "manual",
        invitation: { id: "inv-1", email: "queue@example.com", role: "staff", expires_at: "2026-12-20T10:00:00+05:30" },
        link: "http://localhost:5173/invite/accept?token=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
      })
    }),
  )
  restoreSession(makeSession("admin"))
  await router.navigate("/team", { replace: true })
  render(<App />)

  await user.click(await screen.findByRole("tab", { name: /requests/i }, { timeout: 10_000 }))
  await user.click(await screen.findByRole("button", { name: /^Approve$/ }))
  await user.click(screen.getByRole("button", { name: "Approve and invite" }))
  await started.promise
  const working = screen.getByRole("button", { name: "Working..." })
  expect(working).toBeDisabled()
  await user.click(working)
  expect(calls).toBe(1)
  release.resolve()
  expect(await screen.findByText(/Invitation ready/)).toBeInTheDocument()
  expect(screen.getByDisplayValue(/invite\/accept\?token=/)).toBeInTheDocument()
  await user.keyboard("{Escape}")
  await waitFor(() => expect(screen.queryByText(/Invitation ready/)).not.toBeInTheDocument())
  expect(await screen.findByRole("region", { name: /reviewed requests/i })).toBeInTheDocument()
  expect(screen.getAllByText(/Synthetic Queue Applicant/).length).toBeGreaterThan(0)
})
