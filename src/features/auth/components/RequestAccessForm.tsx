import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react"
import { useForm } from "react-hook-form"
import { isSupabaseConfigured } from "@/shared/config/env"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Textarea } from "@/shared/ui/primitives/textarea"
import { submitAccessRequest } from "@/features/team"
import { requestAccessSchema, type RequestAccessValues } from "../model/forms.ts"
import { authNotConfigured } from "../model/errors.ts"
import { AuthFeedback } from "./AuthFeedback"
import { captureEvent } from "@/shared/lib/analytics"

/**
 * Password-free access request (Pass II overhaul). Credentials are created
 * only during onboarding, after an administrator approves the request and
 * issues an invitation. The confirmation below is deliberately neutral:
 * it never reveals whether the email belongs to an existing account.
 */
export function RequestAccessForm({ email, onBack }: { email: string; onBack: (email: string) => void }) {
  const [formError, setFormError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const requestForm = useForm<RequestAccessValues>({
    resolver: zodResolver(requestAccessSchema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { fullName: "", email, designation: "", message: "" },
  })

  const onRequestAccessSubmit = async (values: RequestAccessValues) => {
    setFormError(null)

    if (!isSupabaseConfigured) {
      setFormError(authNotConfigured)
      return
    }

    try {
      await submitAccessRequest({
        fullName: values.fullName,
        email: values.email,
        designation: values.designation,
        message: values.message,
      })
      setSubmitted(true)
      captureEvent("access_requested", {
        has_designation: Boolean(values.designation?.trim()),
        has_message: Boolean(values.message?.trim()),
      })
    } catch (err) {
      // Rate-limit and validation outcomes carry user-safe messages from
      // the RPC contract; transport failures stay generic.
      const message = err instanceof Error ? err.message : ""
      if (/too many/i.test(message)) {
        setFormError("Too many access requests right now. Please wait a few minutes and try again.")
      } else if (/^(Enter|Check)/.test(message)) {
        setFormError(message)
      } else {
        setFormError(
          "Unable to reach the service. Check your connection and try again.",
        )
      }
    }
  }

  const isBusy = requestForm.formState.isSubmitting

  if (submitted) {
    return (
      <div className="space-y-4">
        <AuthFeedback formError={formError} infoMessage={null} />
        <div className="rounded-lg border border-border bg-surface-low/60 px-4 py-4 text-left">
          <p className="flex items-center gap-2 text-sm font-semibold text-text">
            <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-success-text" />
            Request received
          </p>
          <p className="mt-2 text-sm leading-relaxed text-text-muted">
            Thank you. Your request is with the clinic administrator for review.
          </p>
          <p className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-text-muted">
            <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              If it is approved, you will receive an invitation link at this email
              address to set up your account. Submitting a request does not grant
              access by itself.
            </span>
          </p>
          <p className="mt-2 text-sm leading-relaxed text-text-muted">
            If you were already invited by your clinic administrator, use the
            invitation link from your email or messages instead — you do not
            need a separate request.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11 md:h-10 w-full"
          onClick={() => onBack(requestForm.getValues("email"))}
        >
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          Back to sign in
        </Button>
      </div>
    )
  }

  return (
    <>
      <AuthFeedback formError={formError} infoMessage={null} />
      <p className="mb-4 text-sm leading-relaxed text-text-muted">
        Access is granted by a clinic administrator. Tell us who you are and we
        will pass your request on — if it is approved, you will receive an
        invitation link to set up your account. No password is needed now.
      </p>
      <form
        onSubmit={requestForm.handleSubmit(onRequestAccessSubmit)}
        noValidate
      >
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="req-full-name">Full name</FieldLabel>
            <Input
              id="req-full-name"
              type="text"
              autoComplete="name"
              autoFocus
              placeholder="Priya Sharma"
              disabled={isBusy}
              aria-invalid={Boolean(
                requestForm.formState.errors.fullName,
              )}
              {...requestForm.register("fullName")}
            />
            {requestForm.formState.errors.fullName?.message ? (
              <FieldError>
                {requestForm.formState.errors.fullName.message}
              </FieldError>
            ) : null}
          </Field>

          <Field>
            <FieldLabel htmlFor="req-email">Email</FieldLabel>
            <Input
              id="req-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="staff@clinic.example"
              disabled={isBusy}
              aria-invalid={Boolean(requestForm.formState.errors.email)}
              {...requestForm.register("email")}
            />
            {requestForm.formState.errors.email?.message ? (
              <FieldError>
                {requestForm.formState.errors.email.message}
              </FieldError>
            ) : null}
          </Field>

          <Field>
            <FieldLabel htmlFor="req-designation">
              Designation (optional)
            </FieldLabel>
            <Input
              id="req-designation"
              type="text"
              placeholder="Receptionist"
              disabled={isBusy}
              aria-invalid={Boolean(
                requestForm.formState.errors.designation,
              )}
              {...requestForm.register("designation")}
            />
            {requestForm.formState.errors.designation?.message ? (
              <FieldError>
                {requestForm.formState.errors.designation.message}
              </FieldError>
            ) : null}
          </Field>

          <Field>
            <FieldLabel htmlFor="req-message">
              Message for the administrator (optional)
            </FieldLabel>
            <Textarea
              id="req-message"
              rows={3}
              placeholder="Anything the clinic administrator should know about your request"
              disabled={isBusy}
              aria-invalid={Boolean(requestForm.formState.errors.message)}
              {...requestForm.register("message")}
            />
            {requestForm.formState.errors.message?.message ? (
              <FieldError>{requestForm.formState.errors.message.message}</FieldError>
            ) : null}
          </Field>

          <div className="flex flex-col gap-2 pt-1">
            <Button
              type="submit"
              variant="primary"
              className="h-10 w-full pointer-coarse:h-11"
              loading={isBusy}
            >
              {isBusy ? (
                <span>Submitting...</span>
              ) : (
                <span>Submit request</span>
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-10 w-full text-muted-foreground pointer-coarse:h-11"
              onClick={() => onBack(requestForm.getValues("email"))}
              disabled={isBusy}
            >
              <ArrowLeft data-icon="inline-start" aria-hidden="true" />
              Back to sign in
            </Button>
          </div>
        </FieldGroup>
      </form>
    </>
  )
}
