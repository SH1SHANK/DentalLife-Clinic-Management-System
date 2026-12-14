import { ClipboardList } from "lucide-react"
import * as React from "react"
import { DateInputWithPicker } from "@/features/patients"
import { FormSection } from "@/shared/ui/composites"
import { Checkbox } from "@/shared/ui/primitives/checkbox"
import { Field, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { cn } from "@/shared/lib/utils"
import type { TreatmentDraft } from "../model/treatment-draft"
import { TREATMENT_TYPES } from "../model/treatment-types"

interface TreatmentDoneSectionProps {
  draft: TreatmentDraft
  onDraftChange: (draft: TreatmentDraft) => void
}

export const TreatmentDoneSection = React.memo(function TreatmentDoneSection({
  draft,
  onDraftChange,
}: TreatmentDoneSectionProps) {
  return (
    <FormSection
      id="pf-treatments"
      title="Treatment done"
      description="Select procedures completed and the treatment date."
      icon={ClipboardList}
      iconClassName="text-violet-600 dark:text-violet-400"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend id="treatment-section-title" className="pf-label mb-1">
            Procedures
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
                    ? "border-primary bg-primary-soft text-primary-hover"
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
                    onDraftChange({ ...draft, selected })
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
              onDraftChange({ ...draft, otherDescription: event.target.value })
            }
          />
        </Field>
      )}

      <Field className="gap-1.5 sm:max-w-xs">
        <FieldLabel htmlFor="treatment-date" className="pf-label">
          Treatment date
        </FieldLabel>
        <DateInputWithPicker
          id="treatment-date"
          name="patient_treatment_date"
          value={draft.date}
          onChange={(date) => onDraftChange({ ...draft, date })}
        />
      </Field>
      </div>
    </FormSection>
  )
})
