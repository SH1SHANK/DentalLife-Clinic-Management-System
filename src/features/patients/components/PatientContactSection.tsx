import type { CountryCode } from "libphonenumber-js/min"
import type { UseFormReturn } from "react-hook-form"
import { Controller } from "react-hook-form"
import { AlertCircle, Phone } from "lucide-react"
import { Field, FieldError, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Textarea } from "@/shared/ui/primitives/textarea"
import { FormSection } from "@/shared/ui/composites"
import type { PatientFormValues } from "../model/patient-form"
import { InternationalPhoneInput } from "./InternationalPhoneInput"

interface PatientContactSectionProps {
  form: UseFormReturn<PatientFormValues>
  selectedPhoneCountry: CountryCode
  selectedSecondaryPhoneCountry: CountryCode
  onPhoneCountryChange: (country: CountryCode) => void
  onSecondaryPhoneCountryChange: (country: CountryCode) => void
}

export function PatientContactSection({
  form,
  selectedPhoneCountry,
  selectedSecondaryPhoneCountry,
  onPhoneCountryChange,
  onSecondaryPhoneCountryChange,
}: PatientContactSectionProps) {
  return (
    <FormSection
      id="pf-contact"
      title="Contact information"
      description="Primary and secondary phone numbers, email, and residential address."
      icon={Phone}
      iconClassName="text-teal-600 dark:text-teal-400"
    >
      <div className="flex min-w-0 flex-col gap-4">
        {/* Phone | Secondary phone */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          className="gap-1.5"
          data-invalid={Boolean(form.formState.errors.phone) || undefined}
        >
          <FieldLabel htmlFor="phone" className="pf-label">
            Primary phone{" "}
            <span aria-hidden="true" className="pf-required">*<span className="sr-only">(required)</span></span>
          </FieldLabel>
          <Controller
            control={form.control}
            name="phone"
            render={({ field }) => (
              <InternationalPhoneInput
                id="phone"
                name="patient_phone"
                value={field.value}
                country={selectedPhoneCountry}
                onChange={field.onChange}
                onBlur={field.onBlur}
                onCountryChange={onPhoneCountryChange}
                inputRef={field.ref}
                required
                invalid={Boolean(form.formState.errors.phone)}
                describedBy={
                  form.formState.errors.phone ? "phone-error" : undefined
                }
              />
            )}
          />
          {form.formState.errors.phone && (
            <FieldError
              id="phone-error"
              className="pf-error flex items-center gap-1"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>{form.formState.errors.phone.message}</span>
            </FieldError>
          )}
        </Field>

        <Field
          className="gap-1.5"
          data-invalid={
            Boolean(form.formState.errors.phone_secondary) || undefined
          }
        >
          <FieldLabel htmlFor="phone-secondary" className="pf-label">
            Secondary phone
          </FieldLabel>
          <Controller
            control={form.control}
            name="phone_secondary"
            render={({ field }) => (
              <InternationalPhoneInput
                id="phone-secondary"
                name="patient_phone_secondary"
                value={field.value}
                country={selectedSecondaryPhoneCountry}
                onChange={field.onChange}
                onBlur={field.onBlur}
                onCountryChange={onSecondaryPhoneCountryChange}
                inputRef={field.ref}
                invalid={Boolean(form.formState.errors.phone_secondary)}
                describedBy={
                  form.formState.errors.phone_secondary
                    ? "phone-secondary-error"
                    : undefined
                }
              />
            )}
          />
          {form.formState.errors.phone_secondary && (
            <FieldError
              id="phone-secondary-error"
              className="pf-error flex items-center gap-1"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>{form.formState.errors.phone_secondary.message}</span>
            </FieldError>
          )}
        </Field>
      </div>

      {/* Email */}
      <Field
        className="gap-1.5"
        data-invalid={Boolean(form.formState.errors.email) || undefined}
      >
        <FieldLabel htmlFor="email" className="pf-label">
          Email
        </FieldLabel>
        <Input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="off"
          enterKeyHint="next"
          placeholder="patient@example.com"
          aria-invalid={Boolean(form.formState.errors.email) || undefined}
          aria-describedby={
            form.formState.errors.email ? "email-error" : undefined
          }
          {...form.register("email")}
        />
        {form.formState.errors.email && (
          <FieldError
            id="email-error"
            className="pf-error flex items-center gap-1"
          >
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{form.formState.errors.email.message}</span>
          </FieldError>
        )}
      </Field>

      {/* Address (3 rows, fixed height with internal scroll) */}
      <Field className="gap-1.5">
        <FieldLabel htmlFor="address" className="pf-label">
          Address
        </FieldLabel>
        <Textarea
          id="address"
          rows={3}
          autoComplete="off"
          placeholder="12 MG Road, Hyderabad"
          className="field-sizing-content min-h-16 resize-none"
          {...form.register("address")}
        />
      </Field>
      </div>
    </FormSection>
  )
}
