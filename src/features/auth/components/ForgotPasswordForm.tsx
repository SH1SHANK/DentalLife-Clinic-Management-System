import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowLeft } from "lucide-react"
import { useForm } from "react-hook-form"
import { isSupabaseConfigured } from "@/shared/config/env"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { requestPasswordReset } from "../api/auth.ts"
import { forgotPasswordSchema, type ForgotPasswordValues } from "../model/forms.ts"
import { authNotConfigured } from "../model/errors.ts"
import { AuthFeedback } from "./AuthFeedback"

export function ForgotPasswordForm({ email, onBack }: { email: string; onBack: (email: string) => void }) {
  const [formError, setFormError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const forgotForm = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { email },
  })

  const onForgotSubmit = async (values: ForgotPasswordValues) => {
    setFormError(null)
    setInfoMessage(null)

    if (!isSupabaseConfigured) {
      setFormError(authNotConfigured)
      return
    }

    try {
      const redirectTo = `${window.location.origin}/reset-password`
      const res = await requestPasswordReset(values.email, redirectTo)
      if (!res.ok) {
        setFormError(res.message)
      } else {
        setInfoMessage(res.message)
      }
    } catch {
      setFormError(
        "Unable to reach the authentication service. Check your connection and try again.",
      )
    }
  }

  const isBusy = forgotForm.formState.isSubmitting

  return (
    <>
      <AuthFeedback formError={formError} infoMessage={infoMessage} />
      <form onSubmit={forgotForm.handleSubmit(onForgotSubmit)} noValidate>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="reset-email">Email</FieldLabel>
            <Input
              id="reset-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoFocus
              placeholder="name@clinic.example"
              disabled={isBusy}
              aria-invalid={Boolean(forgotForm.formState.errors.email)}
              aria-describedby={
                forgotForm.formState.errors.email
                  ? "reset-email-error"
                  : undefined
              }
              {...forgotForm.register("email")}
            />
            {forgotForm.formState.errors.email?.message ? (
              <FieldError id="reset-email-error">
                {forgotForm.formState.errors.email.message}
              </FieldError>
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
                <span>Sending link...</span>
              ) : (
                <span>Send reset link</span>
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-10 w-full text-muted-foreground pointer-coarse:h-11"
              onClick={() => onBack(forgotForm.getValues("email"))}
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
