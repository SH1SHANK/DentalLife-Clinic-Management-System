import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"
import { AppointmentDialog } from "@/features/appointments/components/AppointmentDialog"
import { SYNTHETIC_PATIENT } from "../../../../tests/helpers/fixtures.ts"
import { TestProviders } from "../../../../tests/helpers/TestProviders.tsx"

describe("AppointmentDialog accessibility & validation", () => {
  test("renders accessible dialog, validates missing patient/past slot, and closes on Escape", async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const onSaved = vi.fn()

    render(
      <AppointmentDialog
        open
        onOpenChange={onOpenChange}
        initialDate="2020-01-01"
        initialTime="10:00"
        prefillPatient={{
          id: SYNTHETIC_PATIENT.id,
          op_number: SYNTHETIC_PATIENT.op_number,
          full_name: SYNTHETIC_PATIENT.full_name,
          phone: SYNTHETIC_PATIENT.phone,
        }}
        onSaved={onSaved}
      />,
      { wrapper: TestProviders },
    )

    const dialog = screen.getByRole("dialog")
    expect(dialog).toBeInTheDocument()
    expect(screen.getByText(/add appointment/i)).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /^save$/i }))
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument()
    })
    expect(onSaved).not.toHaveBeenCalled()

    await user.keyboard("{Escape}")
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  test("dirty form blocks Escape/close until discard is confirmed; Escape on the confirmation returns to editing", async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const onSaved = vi.fn()

    render(
      <AppointmentDialog
        open
        onOpenChange={onOpenChange}
        initialDate="2026-12-20"
        initialTime="10:00"
        prefillPatient={{
          id: SYNTHETIC_PATIENT.id,
          op_number: SYNTHETIC_PATIENT.op_number,
          full_name: SYNTHETIC_PATIENT.full_name,
          phone: SYNTHETIC_PATIENT.phone,
        }}
        onSaved={onSaved}
      />,
      { wrapper: TestProviders },
    )

    await user.type(
      screen.getByLabelText(/reason for visit/i),
      "Tooth pain",
    )
    onOpenChange.mockClear()

    await user.keyboard("{Escape}")
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(screen.getByText(/discard changes\?/i)).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /keep editing/i }),
    ).toBeInTheDocument()

    // Escape on the confirmation itself returns to editing, not close.
    await user.keyboard("{Escape}")
    expect(screen.queryByText(/discard changes\?/i)).not.toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)

    // Close button re-prompts; Discard then closes.
    await user.click(screen.getByRole("button", { name: /^close$/i }))
    expect(screen.getByText(/discard changes\?/i)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /keep editing/i }))
    expect(screen.queryByText(/discard changes\?/i)).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /^close$/i }))
    await user.click(screen.getByRole("button", { name: /^discard$/i }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onSaved).not.toHaveBeenCalled()
  })

  test("Ctrl+Enter submits the appointment form", async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const onSaved = vi.fn()

    render(
      <AppointmentDialog
        open
        onOpenChange={onOpenChange}
        initialDate="2020-01-01"
        initialTime="10:00"
        prefillPatient={{
          id: SYNTHETIC_PATIENT.id,
          op_number: SYNTHETIC_PATIENT.op_number,
          full_name: SYNTHETIC_PATIENT.full_name,
          phone: SYNTHETIC_PATIENT.phone,
        }}
        onSaved={onSaved}
      />,
      { wrapper: TestProviders },
    )

    await user.keyboard("{Control>}{Enter}{/Control}")
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument()
    })
    expect(onSaved).not.toHaveBeenCalled()
  })
})
