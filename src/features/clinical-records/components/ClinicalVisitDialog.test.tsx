import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { TestProviders } from "../../../../tests/helpers/TestProviders.tsx"
import { ClinicalVisitDialog, type ConsultationPatient } from "./ClinicalVisitDialog.tsx"
import { completeAppointmentWithVisit, createVisitRecord } from "../api/visits.ts"
import { uploadPatientFileBatch } from "@/features/patient-files"

vi.mock("../api/visits.ts", () => ({
  createVisitRecord: vi.fn(async () => ({ id: "visit-1", patient_id: "patient-1" })),
  completeAppointmentWithVisit: vi.fn(async () => ({ id: "visit-1", patient_id: "patient-1" })),
}))

vi.mock("@/features/patient-files", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/patient-files")>()
  return {
    ...actual,
    uploadPatientFileBatch: vi.fn(async () => ({ succeeded: 1, failed: 0 })),
  }
})

const patient: ConsultationPatient = {
  id: "patient-1",
  full_name: "Test Patient",
  op_number: "2026-0001",
  phone: null,
}

function renderDialog(onOpenChange = vi.fn()) {
  render(
    <ClinicalVisitDialog
      open
      onOpenChange={onOpenChange}
      patient={patient}
    />,
    { wrapper: TestProviders },
  )
  return onOpenChange
}

async function stagePdf(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    screen.getByRole("button", { name: /click to add clinical files/i }),
  )
  const filesInput = (await screen.findByRole("button", {
    name: /files & documents/i,
  })) as unknown as HTMLElement
  expect(filesInput).toBeTruthy()
  const input = document.getElementById(
    "clinical-files-files-input",
  ) as HTMLInputElement
  const pdf = new File(["%PDF-1.4"], "consent.pdf", {
    type: "application/pdf",
  })
  await user.upload(input, pdf)
  expect(await screen.findByText("consent.pdf")).toBeInTheDocument()
}

describe("ClinicalVisitDialog attachments", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(createVisitRecord).mockResolvedValue({
      id: "visit-1",
      patient_id: "patient-1",
    } as never)
    vi.mocked(completeAppointmentWithVisit).mockResolvedValue({
      id: "visit-1",
      patient_id: "patient-1",
    } as never)
  })

  test("staged files upload linked to the created visit on save", async () => {
    const user = userEvent.setup()
    const onOpenChange = renderDialog()
    await stagePdf(user)

    await user.click(screen.getByRole("button", { name: /^save visit$/i }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(createVisitRecord).toHaveBeenCalledTimes(1)
    expect(uploadPatientFileBatch).toHaveBeenCalledTimes(1)
    const items = vi.mocked(uploadPatientFileBatch).mock.calls[0][1]
    expect(items[0]?.visitId).toBe("visit-1")
  })

  test("partial upload failure keeps dialog open and retry does not duplicate the visit", async () => {
    const user = userEvent.setup()
    vi.mocked(uploadPatientFileBatch)
      .mockResolvedValueOnce({ succeeded: 0, failed: 1 })
      .mockResolvedValue({ succeeded: 1, failed: 0 })
    const onOpenChange = renderDialog()
    await stagePdf(user)

    await user.click(screen.getByRole("button", { name: /^save visit$/i }))
    expect(
      await screen.findByText(/couldn't upload\. Retry the files below/),
    ).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)

    await user.click(screen.getByRole("button", { name: /^save visit$/i }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(createVisitRecord).toHaveBeenCalledTimes(1)
  })
})
