import { render, screen, waitFor } from "@testing-library/react"
import { TestProviders } from "../../../../tests/helpers/TestProviders.tsx"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"
import {
  PhotosDocumentsSection,
  useStagedPatientFiles,
  type SavedPatientFile,
} from "@/features/patient-files"

function Harness({
  initialSaved = [],
  canDeleteSavedFile = () => true,
  onDeleteSavedFile = vi.fn(async () => true),
}: {
  initialSaved?: SavedPatientFile[]
  canDeleteSavedFile?: (file: SavedPatientFile) => boolean
  onDeleteSavedFile?: (file: SavedPatientFile) => Promise<boolean>
}) {
  const staged = useStagedPatientFiles()
  return (
    <PhotosDocumentsSection
      patientId="a1111111-1111-4111-8111-111111111101"
      isNew={false}
      visits={[]}
      savedFiles={initialSaved}
      staged={staged}
      canDeleteSavedFile={canDeleteSavedFile}
      onDeleteSavedFile={onDeleteSavedFile}
      onUploadStagedFiles={async (_id, items) => ({
        succeeded: items.length,
        failed: 0,
      })}
    />
  )
}

describe("PhotosDocumentsSection staging & deletion", () => {
  test("stages a PDF file and removes it from the queue", async () => {
    const user = userEvent.setup()
    render(<Harness />, { wrapper: TestProviders })

    const fileInput = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    expect(fileInput).not.toBeNull()

    const pdf = new File(["%PDF-1.4"], "consent-form.pdf", {
      type: "application/pdf",
    })
    await user.upload(fileInput, pdf)

    expect(await screen.findByText("consent-form.pdf")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /remove document/i }))
    await waitFor(() => {
      expect(screen.queryByText("consent-form.pdf")).not.toBeInTheDocument()
    })
  })

  test("device choice synchronously clicks the hidden file input", async () => {
    const user = userEvent.setup()
    render(<Harness />, { wrapper: TestProviders })

    const input = document.getElementById(
      "clinical-files-device-input",
    ) as HTMLInputElement
    expect(input).not.toBeNull()
    const clickSpy = vi.spyOn(input, "click")

    await user.click(
      screen.getByRole("button", { name: /click to add clinical files/i }),
    )
    await user.click(
      await screen.findByRole("button", { name: /upload from device/i }),
    )

    expect(clickSpy).toHaveBeenCalledTimes(1)
    // The dialog stays open while the native picker is presented; it
    // closes on picker return (window focus / input change).
    expect(screen.getByRole("dialog")).toBeInTheDocument()
  })

  test("prompts confirmation before deleting a saved file", async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn(async () => true)
    const saved: SavedPatientFile = {
      id: "file-1",
      category: "xray",
      original_file_name: "molar-xray.jpg",
      upload_status: "finalized",
      uploaded_by: null,
      description: null,
      visit_id: null,
      mime_type: "image/jpeg",
      file_size: 2048,
    }

    render(<Harness initialSaved={[saved]} onDeleteSavedFile={onDelete} />, { wrapper: TestProviders })

    expect(screen.getByText("molar-xray.jpg")).toBeInTheDocument()
    await user.click(
      screen.getByRole("button", { name: /archive molar-xray\.jpg/i }),
    )

    expect(await screen.findByText("Archive this file?")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /^archive$/i }))
    await waitFor(() => {
      expect(onDelete).toHaveBeenCalledWith(saved)
    })
  })

  test("omits the saved-file removal action when authorization denies it", () => {
    const file: SavedPatientFile = {
      id: "restricted-file",
      category: "document",
      original_file_name: "synthetic-attachment.pdf",
      upload_status: "finalized",
      file_size: 2048,
      uploaded_by: null,
      description: null,
      visit_id: null,
      mime_type: "application/pdf",
    }
    render(<Harness initialSaved={[file]} canDeleteSavedFile={() => false} />, { wrapper: TestProviders })
    expect(screen.getByText(file.original_file_name)).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /archive|delete/i }),
    ).toBeNull()
  })
})
