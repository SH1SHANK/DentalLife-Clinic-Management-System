import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowLeft } from "lucide-react"
import { useForm } from "react-hook-form"
import { isSupabaseConfigured } from "@/shared/config/env"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { submitAccessRequest } from "@/features/team"
import { requestAccessSchema, type RequestAccessValues } from "../model/forms.ts"
import { authNotConfigured } from "../model/errors.ts"
import { AuthFeedback } from "./AuthFeedback"

export function RequestAccessForm({ email, onBack }: { email: string; onBack: (email: string) => void }) {
  const [formError, setFormError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const requestForm = useForm<RequestAccessValues>({
    resolver: zodResolver(requestAccessSchema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { fullName: "", email, designation: "" },
  })

  const onRequestAccessSubmit = async (values: RequestAccessValues) => {
    setFormError(null)
    setInfoMessage(null)

    if (!isSupabaseConfigured) {
      setFormError(authNotConfigured)
      return
    }

    try {
      const message = await submitAccessRequest({
        fullName: values.fullName,
        email: values.email,
        designation: values.designation,
        password: values.password,
      })
      requestForm.reset({ email: values.email })
      setInfoMessage(`${message} Once approved, sign in with the password you chose.`)
    } catch (err) {
      // Rate-limit and validation outcomes carry user-safe messages from
      // the RPC contract; transport failures stay generic.
      const message = err instanceof Error ? err.message : ""
      if (/too many/i.test(message)) {
        setFormError("Too many access requests right now. Please wait a few minutes and try again.")
      } else if (/^(Enter|Password|Passwords)/.test(message)) {
        setFormError(message)
      } else {
        setFormError(
          "Unable to reach the service. Check your connection and try again.",
        )
      }
    }
  }

  const isBusy = requestForm.formState.isSubmitting

  return (
    <>
      <AuthFeedback formError={formError} infoMessage={infoMessage} />
      {infoMessage ? (
        <Button
            type="button"
            variant="outline"
            className="h-11 md:h-10 w-full"
            onClick={() => onBack(requestForm.getValues("email"))}
          >
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            Back to sign in
          </Button>
      ) : (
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
                <FieldLabel htmlFor="req-password">Password</FieldLabel>
                <Input
                  id="req-password"
                  type="password"
                  autoComplete="new-password"
                  disabled={isBusy}
                  aria-invalid={Boolean(requestForm.formState.errors.password)}
                  {...requestForm.register("password")}
                />
                <p className="text-xs text-muted-foreground">
                  Choose the password you will sign in with once approved.
                </p>
                {requestForm.formState.errors.password?.message ? (
                  <FieldError>{requestForm.formState.errors.password.message}</FieldError>
                ) : null}
              </Field>

              <Field>
                <FieldLabel htmlFor="req-confirm-password">Confirm password</FieldLabel>
                <Input
                  id="req-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  disabled={isBusy}
                  aria-invalid={Boolean(requestForm.formState.errors.confirmPassword)}
                  {...requestForm.register("confirmPassword")}
                />
                {requestForm.formState.errors.confirmPassword?.message ? (
                  <FieldError>{requestForm.formState.errors.confirmPassword.message}</FieldError>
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
      )}
    </>
  )
}
