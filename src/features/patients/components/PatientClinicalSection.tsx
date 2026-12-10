import type { UseFormReturn } from "react-hook-form"
import { Field, FieldLabel } from "@/shared/ui/primitives/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { Textarea } from "@/shared/ui/primitives/textarea"
import { BLOOD_GROUPS } from "../model/demographics"
import type { PatientFormValues } from "../model/patient-form"

interface PatientClinicalSectionProps {
  form: UseFormReturn<PatientFormValues>
  watchedBloodGroup: string | undefined
}

export function PatientClinicalSection({
  form,
  watchedBloodGroup,
}: PatientClinicalSectionProps) {
  return (
    <section
      id="pf-clinical"
      aria-labelledby="medical-section-title"
      className="flex min-w-0 flex-col gap-3 lg:rounded-lg lg:border lg:border-border lg:bg-surface lg:p-4 scroll-mt-24" scroll-mt-24
    >
      <h2
        id="medical-section-title"
        className="pf-section-label border-b border-primary/25 pb-2"
      >
        Medical information
      </h2>

      <Field className="gap-1.5">
        <FieldLabel htmlFor="medical-alerts" className="pf-label">
          Medical alerts
        </FieldLabel>
        <Textarea
          id="medical-alerts"
          rows={2}
          autoComplete="off"
          placeholder="Allergies, current medicines, or conditions affecting treatment"
          className="h-16 min-h-16 resize-y overflow-y-auto"
          {...form.register("medical_alerts")}
        />
      </Field>

      <Field className="gap-1.5">
        <FieldLabel id="blood-group-label" className="pf-label">
          Blood group
        </FieldLabel>
        <Select
          value={watchedBloodGroup || undefined}
          onValueChange={(value) =>
            form.setValue("blood_group", value, { shouldDirty: true })
          }
        >
          <SelectTrigger
            id="blood-group"
            aria-labelledby="blood-group-label"
            className="h-11 min-h-[44px] w-full bg-surface text-base"
          >
            <SelectValue placeholder="Select blood group" />
          </SelectTrigger>
          <SelectContent>
            {BLOOD_GROUPS.map((group) => (
              <SelectItem key={group} value={group} className="text-base">
                {group}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field className="gap-1.5">
        <FieldLabel htmlFor="additional-notes" className="pf-label">
          General notes
        </FieldLabel>
        <Textarea
          id="additional-notes"
          rows={3}
          autoComplete="off"
          placeholder="Relevant background or follow-up reminders"
          className="h-16 min-h-16 resize-y overflow-y-auto"
          {...form.register("general_notes")}
        />
      </Field>
    </section>
  )
}
