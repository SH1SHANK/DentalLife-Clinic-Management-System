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
  onSave?: (body: Record<string, unknown>) => void
  onArchive?: (body: Record<string, unknown>) => void
  opConflict?: { id: string; full_name: string; archived_at: string | null } | null
}

function installRecordHandlers(options: RecordHandlersOptions = {}) {
  const patient = options.patient ?? SYNTHETIC_PATIENT
  let currentArchivedAt = patient.archived_at
  server.use(
    http.get(`${TEST_SUPABASE_URL}/rest/v1/visits`, () =>
      HttpResponse.json([]),
    ),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/patient_files`, () =>
      HttpResponse.json([]),
    ),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, ({ request }) => {
      const url = new URL(request.url)
      const opParam = url.searchParams.get("op_number") ?? ""
      if (opParam.startsWith("ilike.") || opParam.startsWith("imatch.")) {
        return HttpResponse.json(options.opConflict ? [options.opConflict] : [])
      }
      return HttpResponse.json([{ ...patient, archived_at: currentArchivedAt }])
    }),
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/save_patient_tx`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      options.onSave?.(body)
      if (options.opConflict) {
        return HttpResponse.json({
          outcome: "op_conflict",
          op_owner: {
            id: options.opConflict.id,
            full_name: options.opConflict.full_name,
            archived: Boolean(options.opConflict.archived_at),
          },
        })
      }
      return HttpResponse.json({
        outcome: "ok",
        patient_id: body.p_patient_id ?? "new-patient-id",
        revision: 2,
        treatments: 0,
      })
    }),
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/set_patient_archived_tx`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      options.onArchive?.(body)
      currentArchivedAt = body.p_archived ? new Date().toISOString() : null
      return HttpResponse.json({
        outcome: "ok",
        revision: 3,
        archived: body.p_archived,
      })
    }),
  )
}

async function openPatientMoreActions(user: ReturnType<typeof userEvent.setup>) {
  const buttons = await screen.findAllByRole("button", { name: /more/i }, { timeout: 10_000 })
  const trigger =
    buttons.find((b) => /more patient actions/i.test(b.getAttribute("aria-label") ?? "")) ??
    buttons[0]
  await user.click(trigger)
}

async function clickPatientAction(
  user: ReturnType<typeof userEvent.setup>,
  name: RegExp,
) {
  const item =
    screen.queryByRole("menuitem", { name }) ??
    (await screen.findByRole("button", { name }, { timeout: 10_000 }))
  await user.click(item)
}

describe("PatientFormPage record workflow (MSW)", () => {
  test("loads an existing record into the single form owner", { timeout: 20_000 }, async () => {
    installRecordHandlers()
    await openPatientRoute(`/patients/${PATIENT_ID}/edit`)

    expect(
      await screen.findByDisplayValue("Lakshmi Srinivasan", {}, { timeout: 10_000 }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/^OP number/i)).toHaveValue("OP-2026-0501")
    expect(screen.getByDisplayValue(/98400/)).toBeInTheDocument()
  })

  test("shows an OP-number conflict from the availability check on blur", { timeout: 20_000 }, async () => {
    const user = userEvent.setup()
    installRecordHandlers({
      opConflict: {
        id: "other-patient",
        full_name: "Existing Patient",
        archived_at: null,
      },
    })
    await openPatientRoute("/patients/new")

    const opInput = await screen.findByLabelText(/^OP number/i, {}, { timeout: 10_000 })
    await user.type(opInput, "OP-2026-0501")
    await user.tab()

    await waitFor(
      () => {
        expect(screen.queryAllByText(/Existing Patient/).length).toBeGreaterThan(0)
      },
      { timeout: 10_000 },
    )
  })

  test("blocks a duplicate OP number before inserting the patient", { timeout: 20_000 }, async () => {
    const user = userEvent.setup()
    const saves: Record<string, unknown>[] = []
    installRecordHandlers({
      onSave: (body) => saves.push(body),
      opConflict: {
        id: "other-patient",
        full_name: "Existing Patient",
        archived_at: null,
      },
    })
    await openPatientRoute("/patients/new")

    await user.type(await screen.findByLabelText(/^OP number/i, {}, { timeout: 10_000 }), "OP-2026-0501")
    await user.type(screen.getByLabelText(/Patient name/i), "Synthetic Rao")
    await user.type(screen.getByLabelText(/^Primary phone/i), "9876543210")
    await user.click(screen.getByRole("button", { name: /register patient/i }))

    await waitFor(() => {
      expect(screen.getAllByText(/Existing Patient/).length).toBeGreaterThan(0)
    })
    // The save RPC is called but returns op_conflict; the UI shows the conflict.
    expect(saves).toHaveLength(1)
  })

  test("creates a patient with the trimmed payload and navigates to the new record", { timeout: 20_000 }, async () => {
    const user = userEvent.setup()
    const saves: Record<string, unknown>[] = []
    installRecordHandlers({ onSave: (body) => saves.push(body) })
    await openPatientRoute("/patients/new")

    await user.type(await screen.findByLabelText(/^OP number/i, {}, { timeout: 10_000 }), "OP-2026-0999")
    await user.type(screen.getByLabelText(/Patient name/i), "  Synthetic Rao  ")
    await user.type(screen.getByLabelText(/^Primary phone/i), "9876543210")
    await user.click(screen.getByRole("button", { name: /register patient/i }))

    await waitFor(() => expect(saves).toHaveLength(1))
    const input = saves[0]?.p_input as Record<string, unknown> | undefined
    expect(input?.op_number).toBe("OP-2026-0999")
    expect(input?.full_name).toBe("Synthetic Rao")

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/patients/new-patient-id"),
    )
  })

  test("warns before leaving a dirty form", { timeout: 20_000 }, async () => {
    const user = userEvent.setup()
    installRecordHandlers()
    await openPatientRoute(`/patients/${PATIENT_ID}/edit`)

    const nameInput = await screen.findByDisplayValue("Lakshmi Srinivasan", {}, { timeout: 10_000 })
    await user.clear(nameInput)
    await user.type(nameInput, "Lakshmi S.")
    await user.click(screen.getAllByRole("button", { name: /^cancel$/i })[0])

    expect(
      (await screen.findAllByText(/leave without saving/i)).length,
    ).toBeGreaterThan(0)
  })

  test("archives the patient through the More menu", { timeout: 20_000 }, async () => {
    const user = userEvent.setup()
    const archives: Record<string, unknown>[] = []
    installRecordHandlers({ onArchive: (body) => archives.push(body) })
    await openPatientRoute(`/patients/${PATIENT_ID}`)

    expect((await screen.findAllByText(/Lakshmi Srinivasan/, {}, { timeout: 10_000 })).length).toBeGreaterThan(0)
    await openPatientMoreActions(user)
    await clickPatientAction(user, /archive patient/i)
    await user.click(screen.getByRole("button", { name: /^archive patient$/i }))

    await waitFor(() => expect(archives.length).toBeGreaterThan(0))
    expect(archives[0]?.p_archived).toBe(true)
  })

  test("restores an archived patient and flips the menu back to Archive", { timeout: 20_000 }, async () => {
    const user = userEvent.setup()
    const archives: Record<string, unknown>[] = []
    installRecordHandlers({
      patient: {
        ...SYNTHETIC_PATIENT,
        archived_at: "2026-12-08T10:00:00.000Z",
      },
      onArchive: (body) => archives.push(body),
    })
    await openPatientRoute(`/patients/${PATIENT_ID}`)

    expect((await screen.findAllByText(/Lakshmi Srinivasan/, {}, { timeout: 10_000 })).length).toBeGreaterThan(0)
    await openPatientMoreActions(user)
    await clickPatientAction(user, /restore patient/i)
    await user.click(screen.getByRole("button", { name: /^restore patient$/i }))

    await waitFor(() => expect(archives).toEqual([expect.objectContaining({ p_archived: false, p_patient_id: PATIENT_ID })]))
    // Wait for the confirm dialog to unmount before querying the shell header.
    await waitFor(() =>
      expect(screen.queryAllByRole("alertdialog")).toHaveLength(0),
    )
    await openPatientMoreActions(user)
    const archiveAgain =
      screen.queryByRole("menuitem", { name: /archive patient/i }) ??
      (await screen.findByRole("button", { name: /^archive patient$/i }, { timeout: 10_000 }))
    expect(archiveAgain).toBeInTheDocument()
  })
})
