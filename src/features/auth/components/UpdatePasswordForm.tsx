import { useContext, useEffect, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Eye, EyeOff } from "lucide-react"
import { useForm, useWatch } from "react-hook-form"
import { isSupabaseConfigured } from "@/shared/config/env"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { updateUserPassword } from "../api/auth.ts"
import { updatePasswordSchema, type UpdatePasswordValues } from "../model/forms.ts"
import { AuthFeedback } from "./AuthFeedback"
import { PasswordStrengthMeter } from "./PasswordStrength"
import { AuthContext } from "../providers/auth-context.ts"
import { preloadPasswordStrength } from "@/shared/lib/password-strength"

export function UpdatePasswordForm({ onPasswordUpdated }: { onPasswordUpdated?: () => void }) {
  // Optional context: recovery rendering is always inside AuthProvider in
  // the app, but the form stays renderable standalone (tests/showcase).
  const authContext = useContext(AuthContext)
  const authState = authContext?.state
  const authEmail =
    authState?.status === "ready"
      ? authState.access.email
      : authState?.status === "blocked" || authState?.status === "recovery"
        ? authState.email
        : null
  const authFullName = authState?.status === "ready" ? authState.access.fullName : null
  useEffect(() => {
    preloadPasswordStrength()
  }, [])
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const updateForm = useForm<UpdatePasswordValues>({
    resolver: zodResolver(updatePasswordSchema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { password: "", confirmPassword: "" },
  })

  const onUpdateSubmit = async (values: UpdatePasswordValues) => {
    setFormError(null)
    setInfoMessage(null)

    if (!isSupabaseConfigured) {
      setFormError("Authentication is not configured.")
      return
    }

    try {
      const res = await updateUserPassword(values.password)
      if (!res.ok) {
        setFormError(res.message)
        updateForm.setValue("password", "")
        updateForm.setValue("confirmPassword", "")
      } else {
        setInfoMessage("Password updated. Returning to the clinic workspace.")
        onPasswordUpdated?.()
      }
    } catch {
      setFormError("Unable to update your password. Please try again.")
      updateForm.setValue("password", "")
      updateForm.setValue("confirmPassword", "")
    }
  }

  const isBusy = updateForm.formState.isSubmitting
  const watchedPassword = useWatch({ control: updateForm.control, name: "password" })
  const watchedConfirm = useWatch({ control: updateForm.control, name: "confirmPassword" })

  return (
    <>
      <AuthFeedback formError={formError} infoMessage={infoMessage} />
      <form onSubmit={updateForm.handleSubmit(onUpdateSubmit)} noValidate>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="new-password">New password</FieldLabel>
            <div className="relative">
              <Input
                id="new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                autoFocus
                placeholder="At least 8 characters"
                className="pr-11"
                disabled={isBusy}
                aria-invalid={Boolean(
                  updateForm.formState.errors.password,
                )}
                aria-describedby={
                  updateForm.formState.errors.password
                    ? "new-password-error"
                    : undefined
                }
                {...updateForm.register("password")}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={isBusy}
                aria-label={
                  showPassword ? "Hide password" : "Show password"
                }
                aria-pressed={showPassword}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 size-9 text-muted-foreground hover:bg-transparent hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </Button>
            </div>
            {updateForm.formState.errors.password?.message ? (
              <FieldError id="new-password-error">
                {updateForm.formState.errors.password.message}
              </FieldError>
            ) : null}
            <PasswordStrengthMeter
              password={watchedPassword ?? ""}
              userInputs={[authEmail ?? "", authFullName ?? ""]}
              requirements={[
                { id: "length", label: "At least 8 characters", satisfied: (watchedPassword?.length ?? 0) >= 8, enforced: true },
                { id: "match", label: "Passwords match", satisfied: Boolean(watchedPassword) && watchedPassword === watchedConfirm, enforced: true },
              ]}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="confirm-password">
              Confirm password
            </FieldLabel>
            <div className="relative">
              <Input
                id="confirm-password"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                className="pr-11"
                disabled={isBusy}
                aria-invalid={Boolean(
                  updateForm.formState.errors.confirmPassword,
                )}
                aria-describedby={
                  updateForm.formState.errors.confirmPassword
                    ? "confirm-password-error"
                    : undefined
                }
                {...updateForm.register("confirmPassword")}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                disabled={isBusy}
                aria-label={
                  showConfirmPassword ? "Hide password" : "Show password"
                }
                aria-pressed={showConfirmPassword}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 size-9 text-muted-foreground hover:bg-transparent hover:text-foreground"
              >
                {showConfirmPassword ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </Button>
            </div>
            {updateForm.formState.errors.confirmPassword?.message ? (
              <FieldError id="confirm-password-error">
                {updateForm.formState.errors.confirmPassword.message}
              </FieldError>
            ) : null}
          </Field>

          <Button
            type="submit"
            variant="primary"
            className="mt-1 h-10 w-full pointer-coarse:h-11"
            loading={isBusy}
          >
            {isBusy ? (
              <span>Updating...</span>
            ) : (
              <span>Update password</span>
            )}
          </Button>
        </FieldGroup>
      </form>
    </>
  )
}
