import { AlertCircle } from "lucide-react"
import type { UseFormReturn } from "react-hook-form"
import { Link } from "react-router"
import { formatDateIN } from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"
import { Field, FieldError, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group"
import type { OpConflict } from "../api/patients"
import { SEX_OPTIONS } from "../model/demographics"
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

  return (
    <section
      id="pf-details"
      aria-labelledby="patient-section-title"
      className="flex min-w-0 flex-col gap-3 lg:rounded-lg lg:border lg:border-border lg:bg-surface lg:p-4 scroll-mt-24" scroll-mt-24
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-primary/25 pb-2">
        <h2 id="patient-section-title" className="pf-section-label">
          Patient details
        </h2>
        {!isNew && (
          <p className="text-base font-medium text-[var(--pf-fg-muted)]">
            <span className="font-semibold text-[var(--pf-fg)]">Registered:</span>{" "}
            {formatDateIN(registrationDate)}
          </p>
        )}
      </div>

      {/* OP No | Date */}
      <div className="grid grid-cols-[1fr_1.2fr] gap-3">
        <Field className="gap-1.5" data-invalid={opInvalid || undefined}>
          <FieldLabel htmlFor="op-number" className="pf-label">
            OP No{" "}
            <span aria-hidden="true" className="pf-required">
              Required
            </span>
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
            placeholder="2026-0418"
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
                  className="font-bold underline"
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
          <span aria-hidden="true" className="pf-required">
            Required
          </span>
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

      {/* Age | Sex chips (label aligned) */}
      <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-start gap-3">
        <Field
          className="gap-0"
          data-invalid={Boolean(form.formState.errors.age_years) || undefined}
        >
          <FieldLabel htmlFor="age-years" className="pf-label">
            Age
          </FieldLabel>
          <Input
            id="age-years"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            enterKeyHint="next"
            placeholder="45"
            className="tabular-nums"
            aria-invalid={
              Boolean(form.formState.errors.age_years) || undefined
            }
            aria-describedby={
              form.formState.errors.age_years ? "age-error" : undefined
            }
            {...form.register("age_years")}
          />
          {form.formState.errors.age_years && (
            <FieldError id="age-error" className="pf-error flex items-center gap-1">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>{form.formState.errors.age_years.message}</span>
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
            className="flex flex-wrap gap-1"
          >
            {SEX_OPTIONS.map((opt) => {
              const selected = watchedSex === opt
              return (
                <label
                  key={opt}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-sm font-medium",
                    selected
                      ? "border-primary bg-primary-soft text-primary-hover"
                      : "border-[var(--pf-border)] bg-surface text-foreground hover:bg-muted",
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
    </section>
  )
}
