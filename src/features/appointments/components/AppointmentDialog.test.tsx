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
})
