import * as React from "react"
import { DateInputWithPicker } from "@/features/patients"
import { Checkbox } from "@/shared/ui/primitives/checkbox"
import { Field, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { TREATMENT_TYPES, type TreatmentType } from "@/features/clinical-records"
import { getTodayInKolkata } from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"

export interface TreatmentDraft {
  selected: TreatmentType[]
  otherDescription: string
  date: string
}

interface TreatmentDoneSectionProps {
  resetKey: number
  onDraftChange: (draft: TreatmentDraft) => void
}

const emptyDraft = (): TreatmentDraft => ({
  selected: [],
  otherDescription: "",
  date: getTodayInKolkata(),
})

export const TreatmentDoneSection = React.memo(function TreatmentDoneSection({
  resetKey,
  onDraftChange,
}: TreatmentDoneSectionProps) {
  const [draft, setDraft] = React.useState(emptyDraft)

  React.useEffect(() => {
    if (resetKey === 0) return
    const nextDraft = emptyDraft()
    setDraft(nextDraft)
    onDraftChange(nextDraft)
  }, [resetKey, onDraftChange])

  const updateDraft = (nextDraft: TreatmentDraft) => {
    setDraft(nextDraft)
    onDraftChange(nextDraft)
  }

  return (
    <section
      aria-labelledby="treatment-section-title"
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-[var(--pf-pink-soft)] p-3"
    >
      <fieldset className="flex flex-col gap-2">
        <legend id="treatment-section-title" className="pf-section-label mb-1">
          Treatment done
        </legend>
        <div className="flex flex-wrap gap-2">
          {TREATMENT_TYPES.map((treatment) => {
            const checked = draft.selected.includes(treatment)
            return (
              <label
                key={treatment}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-1.5 text-base font-medium",
                  checked
                    ? "border-[#E5007D] bg-[#fff0f7] text-[#4B176B]"
                    : "border-[var(--pf-border)] bg-surface text-foreground hover:bg-muted",
                )}
              >
                <Checkbox
                  checked={checked}
                  className="transition-none"
                  onCheckedChange={(value) => {
                    const selected =
                      value === true
                        ? [...draft.selected, treatment]
                        : draft.selected.filter((item) => item !== treatment)
                    updateDraft({ ...draft, selected })
                  }}
                />
                <span>{treatment}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      {draft.selected.includes("Other") && (
        <Field className="gap-1.5">
          <FieldLabel htmlFor="other-treatment" className="pf-label">
            Other treatment
          </FieldLabel>
          <Input
            id="other-treatment"
            name="patient_other_treatment"
            type="text"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Describe treatment"
            value={draft.otherDescription}
            onChange={(event) =>
              updateDraft({ ...draft, otherDescription: event.target.value })
            }
          />
        </Field>
      )}

      <Field className="gap-1.5">
        <FieldLabel htmlFor="treatment-date" className="pf-label">
          Treatment date
        </FieldLabel>
        <DateInputWithPicker
          id="treatment-date"
          name="patient_treatment_date"
          value={draft.date}
          onChange={(date) => updateDraft({ ...draft, date })}
        />
      </Field>
    </section>
  )
})
