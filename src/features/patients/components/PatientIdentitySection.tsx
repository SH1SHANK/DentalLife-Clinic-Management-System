import { AlertCircle } from "lucide-react"
import { useWatch, type UseFormReturn } from "react-hook-form"
import { Link } from "react-router"
import { formatDateIN, getTodayInKolkata, isValidDateKey } from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"
import { Field, FieldError, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group"
import { FormSection } from "@/shared/ui/composites"
import type { OpConflict } from "../api/patients"
import { ageInYears, SEX_OPTIONS } from "../model/demographics"
import type { PatientFormValues } from "../model/patient-form"
import { DateInputWithPicker } from "./DateInputWithPicker"

interface PatientIdentitySectionProps {
  form: UseFormReturn<PatientFormValues>
  isNew: boolean
  canEditOpNumber: boolean
  registrationDate: string
  onRegistrationDateChange: (value: string) => void
  opConflict: OpConflict | null
  onCheckOpNumber: (value: string) => void
  watchedSex: string | undefined
}

export function PatientIdentitySection({
  form,
  isNew,
  canEditOpNumber,
  registrationDate,
  onRegistrationDateChange,
  opConflict,
  onCheckOpNumber,
  watchedSex,
}: PatientIdentitySectionProps) {
  const opField = form.register("op_number", {
    onBlur: (event) => onCheckOpNumber(event.target.value),
  })
  const opInvalid = Boolean(form.formState.errors.op_number || opConflict)
  const birthDate = useWatch({ control: form.control, name: "date_of_birth" })
  const today = getTodayInKolkata()
  const age = isValidDateKey(birthDate) && birthDate >= "1900-01-01" && birthDate <= today
    ? ageInYears(birthDate, today)
    : null

  return (
    <FormSection
      id="pf-details"
      title="Patient details"
      description="OP number, registration date, and demographics."
      aside={
        !isNew ? (
          <p className="text-xs font-medium text-gray-500">
            Registered{" "}
            <span className="tabular-nums text-gray-900">
              {formatDateIN(registrationDate)}
            </span>
          </p>
        ) : undefined
      }
      className="scroll-mt-24"
    >
      <div className="flex min-w-0 flex-col gap-4">
        {/* OP No | Date */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field className="gap-1.5" data-invalid={opInvalid || undefined}>
          <FieldLabel htmlFor="op-number" className="pf-label">
            OP No{" "}
            <span aria-hidden="true" className="pf-required">*<span className="sr-only">(required)</span></span>
          </FieldLabel>
          <Input
            id="op-number"
            type="text"
            required
            aria-required="true"
            inputMode="text"
            autoComplete="off"
            enterKeyHint="next"
            autoFocus={isNew}
            readOnly={!canEditOpNumber}
            placeholder="e.g. 1042"
            aria-invalid={opInvalid || undefined}
            aria-describedby={
              form.formState.errors.op_number
                ? "op-number-error"
                : opConflict
                  ? "op-number-conflict"
                  : undefined
            }
            {...opField}
          />
          {form.formState.errors.op_number && (
            <FieldError
              id="op-number-error"
              className="pf-error flex items-center gap-1"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>{form.formState.errors.op_number.message}</span>
            </FieldError>
          )}
          {opConflict && (
            <p
              id="op-number-conflict"
              className="pf-error flex flex-wrap items-center gap-1 text-destructive"
              role="alert"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>
                Used by{" "}
                <Link
                  to={`/patients/${opConflict.id}`}
                  className="font-semibold underline"
                >
                  {opConflict.full_name}
                </Link>
                {opConflict.archived ? " (archived)" : ""}.
              </span>
            </p>
          )}
        </Field>

        <Field className="gap-1.5">
          <FieldLabel
            htmlFor="registration-date"
            className="pf-label whitespace-nowrap"
          >
            Registration date
          </FieldLabel>
          <DateInputWithPicker
            id="registration-date"
            name="patient_registration_date"
            value={registrationDate}
            onChange={onRegistrationDateChange}
            disabled={!isNew}
          />
        </Field>
      </div>

      {/* Patient name */}
      <Field
        className="gap-1.5"
        data-invalid={Boolean(form.formState.errors.full_name) || undefined}
      >
        <FieldLabel htmlFor="full-name" className="pf-label">
          Patient name{" "}
          <span aria-hidden="true" className="pf-required">*<span className="sr-only">(required)</span></span>
        </FieldLabel>
        <Input
          id="full-name"
          required
          aria-required="true"
          type="text"
          autoComplete="off"
          enterKeyHint="next"
          placeholder="Aarav Sharma"
          aria-invalid={Boolean(form.formState.errors.full_name) || undefined}
          aria-describedby={
            form.formState.errors.full_name ? "full-name-error" : undefined
          }
          {...form.register("full_name")}
        />
        {form.formState.errors.full_name && (
          <FieldError
            id="full-name-error"
            className="pf-error flex items-center gap-1"
          >
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{form.formState.errors.full_name.message}</span>
          </FieldError>
        )}
      </Field>

      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <Field
          className="gap-1.5"
          data-invalid={Boolean(form.formState.errors.date_of_birth) || undefined}
        >
          <FieldLabel htmlFor="date-of-birth" className="pf-label">
            Date of birth
            {age !== null && <span className="tabular-nums text-gray-500"> · {age} yrs</span>}
          </FieldLabel>
          <DateInputWithPicker
            id="date-of-birth"
            name="date_of_birth"
            value={birthDate ?? ""}
            min="1900-01-01"
            max={today}
            placeholder="Select date of birth"
            onChange={(value) =>
              form.setValue("date_of_birth", value, {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
          />
          {form.formState.errors.date_of_birth && (
            <FieldError id="birth-date-error" className="pf-error flex items-center gap-1">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>{form.formState.errors.date_of_birth.message}</span>
            </FieldError>
          )}
        </Field>

        <fieldset id="sex-group" className="flex min-w-0 flex-col gap-1.5">
          <legend className="pf-label">Sex</legend>
          <RadioGroup
            value={watchedSex ?? ""}
            onValueChange={(value) =>
              form.setValue("sex", value ?? "", { shouldDirty: true })
            }
            className="inline-flex w-auto flex-wrap gap-1 self-start rounded-lg border border-border bg-surface-low p-1"
          >
            {SEX_OPTIONS.map((opt) => {
              const selected = watchedSex === opt
              return (
                <label
                  key={opt}
                  className={cn(
                    "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
                    selected
                      ? "bg-surface text-primary-hover shadow-elev-1"
                      : "text-text-muted hover:text-foreground",
                  )}
                >
                  <RadioGroupItem id={`sex-${opt}`} value={opt} />
                  <span>{opt}</span>
                </label>
              )
            })}
          </RadioGroup>
        </fieldset>
      </div>
      </div>
    </FormSection>
  )
}
