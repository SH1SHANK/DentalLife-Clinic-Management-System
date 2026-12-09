import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, test, vi } from "vitest"
import { App } from "@/app/App"
import { router } from "@/app/router"
import { restoreSession } from "../helpers/auth"
import { SYNTHETIC_PATIENT, makeSession } from "../helpers/fixtures"
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"

afterEach(() => vi.restoreAllMocks())

const PATIENT_ID = SYNTHETIC_PATIENT.id

type TestPatient = Omit<typeof SYNTHETIC_PATIENT, "archived_at"> & {
  archived_at: string | null
}

async function openPatientRoute(path: string) {
  restoreSession(makeSession("staff"))
  await router.navigate(path, { replace: true })
  render(<App />)
}

interface RecordHandlersOptions {
  patient?: TestPatient
  onInsert?: (body: Record<string, unknown>) => void
  onUpdate?: (body: Record<string, unknown>) => void
  opConflict?: { id: string; full_name: string; archived_at: string | null } | null
}

function installRecordHandlers(options: RecordHandlersOptions = {}) {
  const patient = options.patient ?? SYNTHETIC_PATIENT
  server.use(
    http.get(`${TEST_SUPABASE_URL}/rest/v1/visits`, () =>
      HttpResponse.json([]),
    ),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/patient_files`, () =>
      HttpResponse.json([]),
    ),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, ({ request }) => {
      const url = new URL(request.url)
      if (url.searchParams.get("op_number")?.startsWith("ilike.")) {
        return HttpResponse.json(options.opConflict ? [options.opConflict] : [])
      }
      return HttpResponse.json([patient])
    }),
    http.post(`${TEST_SUPABASE_URL}/rest/v1/patients`, async ({ request }) => {
      options.onInsert?.((await request.json()) as Record<string, unknown>)
      return HttpResponse.json({ id: "new-patient-id" })
    }),
    http.patch(`${TEST_SUPABASE_URL}/rest/v1/patients`, async ({ request }) => {
      options.onUpdate?.((await request.json()) as Record<string, unknown>)
      return new HttpResponse(null, { status: 204 })
    }),
  )
}

describe("PatientFormPage record workflow (MSW)", () => {
  test("loads an existing record into the single form owner", async () => {
    installRecordHandlers()
    await openPatientRoute(`/patients/${PATIENT_ID}`)

    expect(
      await screen.findByDisplayValue("Lakshmi Srinivasan"),
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/^OP No/i)).toHaveValue("OP-2026-0501")
    expect(screen.getByDisplayValue(/98400/)).toBeInTheDocument()
  })

  test("shows an OP-number conflict from the availability check on blur", async () => {
    const user = userEvent.setup()
    installRecordHandlers({
      opConflict: {
        id: "other-patient",
        full_name: "Existing Patient",
        archived_at: null,
      },
    })
    await openPatientRoute("/patients/new")

    const opInput = await screen.findByLabelText(/^OP No/i)
    await user.type(opInput, "OP-2026-0501")
    await user.tab()

    expect(
      (await screen.findAllByText(/Existing Patient/)).length,
    ).toBeGreaterThan(0)
  })

  test("blocks a duplicate OP number before inserting the patient", async () => {
    const user = userEvent.setup()
    const inserts: Record<string, unknown>[] = []
    installRecordHandlers({
      onInsert: (body) => inserts.push(body),
      opConflict: {
        id: "other-patient",
        full_name: "Existing Patient",
        archived_at: null,
      },
    })
    await openPatientRoute("/patients/new")

    await user.type(await screen.findByLabelText(/^OP No/i), "OP-2026-0501")
    await user.type(screen.getByLabelText(/Patient name/i), "Synthetic Rao")
    await user.type(screen.getByLabelText(/^Phone/i), "9876543210")
    await user.click(screen.getByRole("button", { name: /save patient/i }))

    await waitFor(() => {
      expect(screen.getAllByText(/Existing Patient/).length).toBeGreaterThan(0)
    })
    expect(inserts).toHaveLength(0)
  })

  test("creates a patient with the trimmed payload and navigates to the new record", async () => {
    const user = userEvent.setup()
    const inserts: Record<string, unknown>[] = []
    installRecordHandlers({ onInsert: (body) => inserts.push(body) })
    await openPatientRoute("/patients/new")

    await user.type(await screen.findByLabelText(/^OP No/i), "OP-2026-0999")
    await user.type(screen.getByLabelText(/Patient name/i), "  Synthetic Rao  ")
    await user.type(screen.getByLabelText(/^Phone/i), "9876543210")
    await user.click(screen.getByRole("button", { name: /save patient/i }))

    await waitFor(() => expect(inserts).toHaveLength(1))
    expect(inserts[0]?.op_number).toBe("OP-2026-0999")
    expect(inserts[0]?.full_name).toBe("Synthetic Rao")
    expect(inserts[0]?.archived_at).toBeUndefined()

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/patients/new-patient-id"),
    )
  })

  test("warns before leaving a dirty form", async () => {
    const user = userEvent.setup()
    installRecordHandlers()
    await openPatientRoute(`/patients/${PATIENT_ID}`)

    const nameInput = await screen.findByDisplayValue("Lakshmi Srinivasan")
    await user.clear(nameInput)
    await user.type(nameInput, "Lakshmi S.")
    await user.click(screen.getByRole("button", { name: /^cancel$/i }))

    expect(
      (await screen.findAllByText(/leave without saving/i)).length,
    ).toBeGreaterThan(0)
  })

  test("archives the patient through the More menu", async () => {
    const user = userEvent.setup()
    const updates: Record<string, unknown>[] = []
    installRecordHandlers({ onUpdate: (body) => updates.push(body) })
    await openPatientRoute(`/patients/${PATIENT_ID}`)

    await screen.findByDisplayValue("Lakshmi Srinivasan")
    await user.click(screen.getByRole("button", { name: /more actions/i }))
    await user.click(
      await screen.findByRole("menuitem", { name: /archive patient/i }),
    )
    await user.click(screen.getByRole("button", { name: /^archive patient$/i }))

    await waitFor(() => expect(updates.length).toBeGreaterThan(0))
    expect(typeof updates[0]?.archived_at).toBe("string")
  })

  test("restores an archived patient and flips the menu back to Archive", async () => {
    const user = userEvent.setup()
    const updates: Record<string, unknown>[] = []
    installRecordHandlers({
      patient: {
        ...SYNTHETIC_PATIENT,
        archived_at: "2026-12-08T10:00:00.000Z",
      },
      onUpdate: (body) => updates.push(body),
    })
    await openPatientRoute(`/patients/${PATIENT_ID}`)

    await screen.findByDisplayValue("Lakshmi Srinivasan")
    await user.click(screen.getByRole("button", { name: /more actions/i }))
    await user.click(
      await screen.findByRole("menuitem", { name: /restore patient/i }),
    )
    await user.click(screen.getByRole("button", { name: /^restore patient$/i }))

    await waitFor(() => expect(updates).toEqual([{ archived_at: null }]))
    // Wait for the confirm dialog to unmount before querying the shell header.
    await waitFor(() =>
      expect(screen.queryAllByRole("alertdialog")).toHaveLength(0),
    )
    await user.click(screen.getByRole("button", { name: /more actions/i }))
    expect(
      await screen.findByRole("menuitem", { name: /archive patient/i }),
    ).toBeInTheDocument()
  })
})
