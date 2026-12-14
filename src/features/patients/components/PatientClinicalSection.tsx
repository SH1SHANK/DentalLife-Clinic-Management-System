import { HeartPulse } from "lucide-react"
import type { UseFormReturn } from "react-hook-form"
import { FormSection } from "@/shared/ui/composites"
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
    <FormSection
      id="pf-clinical"
      title="Medical history & notes"
      description="Allergies, current medications, blood group, and clinical reminders."
      icon={HeartPulse}
      iconClassName="text-danger-text"
    >
      <div className="flex min-w-0 flex-col gap-4">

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
        {/* Touch-friendly chips on phones; the select remains on sm+ */}
        <div className="flex flex-wrap gap-1.5 sm:hidden" role="group" aria-labelledby="blood-group-label">
          {BLOOD_GROUPS.map((group) => {
            const selected = watchedBloodGroup === group
            return (
              <button
                key={group}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  form.setValue("blood_group", selected ? "" : group, {
                    shouldDirty: true,
                  })
                }
                className={`min-h-11 rounded-full border px-3.5 text-sm font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring ${
                  selected
                    ? "border-transparent bg-primary text-on-primary"
                    : "border-border-standard bg-surface text-text-muted hover:text-text"
                }`}
              >
                {group}
              </button>
            )
          })}
        </div>
        <div className="hidden sm:block">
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
        </div>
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
      </div>
    </FormSection>
  )
}
