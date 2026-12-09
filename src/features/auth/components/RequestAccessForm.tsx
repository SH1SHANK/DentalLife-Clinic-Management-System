import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowLeft } from "lucide-react"
import { useForm } from "react-hook-form"
import { isSupabaseConfigured } from "@/shared/config/env"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { submitAccessRequest } from "@/features/team"
import { requestAccessSchema, type RequestAccessValues } from "../model/forms.ts"
import { authNotConfigured } from "../model/errors.ts"
import { AuthFeedback } from "./AuthFeedback"

export function RequestAccessForm({ email, onBack }: { email: string; onBack: (email: string) => void }) {
  const [formError, setFormError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const requestForm = useForm<RequestAccessValues>({
    resolver: zodResolver(requestAccessSchema),
    mode: "onBlur",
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
      })
      requestForm.reset()
      setInfoMessage(message)
    } catch {
      setFormError(
        "Unable to reach the service. Check your connection and try again.",
      )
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
            onClick={() => onBack(email)}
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
              <Field
                data-invalid={
                  Boolean(requestForm.formState.errors.fullName) || undefined
                }
              >
                <FieldLabel htmlFor="req-full-name">Full name</FieldLabel>
                <Input
                  id="req-full-name"
                  type="text"
                  autoComplete="name"
                  autoFocus
                  placeholder="Priya Sharma"
                  className="h-11 md:h-10 px-3"
                  disabled={isBusy}
                  aria-invalid={Boolean(
                    requestForm.formState.errors.fullName,
                  )}
                  {...requestForm.register("fullName")}
                />
                {requestForm.formState.errors.fullName && (
                  <FieldError>
                    {requestForm.formState.errors.fullName.message}
                  </FieldError>
                )}
              </Field>

              <Field
                data-invalid={
                  Boolean(requestForm.formState.errors.email) || undefined
                }
              >
                <FieldLabel htmlFor="req-email">Email</FieldLabel>
                <Input
                  id="req-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="staff@clinic.example"
                  className="h-11 md:h-10 px-3"
                  disabled={isBusy}
                  aria-invalid={Boolean(requestForm.formState.errors.email)}
                  {...requestForm.register("email")}
                />
                {requestForm.formState.errors.email && (
                  <FieldError>
                    {requestForm.formState.errors.email.message}
                  </FieldError>
                )}
              </Field>

              <Field
                data-invalid={
                  Boolean(requestForm.formState.errors.designation) ||
                  undefined
                }
              >
                <FieldLabel htmlFor="req-designation">
                  Designation (optional)
                </FieldLabel>
                <Input
                  id="req-designation"
                  type="text"
                  placeholder="Receptionist"
                  className="h-11 md:h-10 px-3"
                  disabled={isBusy}
                  aria-invalid={Boolean(
                    requestForm.formState.errors.designation,
                  )}
                  {...requestForm.register("designation")}
                />
                {requestForm.formState.errors.designation && (
                  <FieldError>
                    {requestForm.formState.errors.designation.message}
                  </FieldError>
                )}
              </Field>

              <div className="flex flex-col gap-2 pt-1">
                <Button
                  type="submit"
                  className="h-11 md:h-10 w-full"
                  disabled={isBusy}
                  aria-busy={isBusy}
                >
                  {isBusy ? (
                    <>
                      <Spinner data-icon="inline-start" aria-hidden="true" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <span>Submit request</span>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 md:h-10 w-full text-muted-foreground"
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
