import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Eye, EyeOff } from "lucide-react"
import { useForm } from "react-hook-form"
import { isSupabaseConfigured } from "@/shared/config/env"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { signInWithEmail } from "../api/auth.ts"
import { signInSchema, type SignInValues } from "../model/forms.ts"
import { authNotConfigured } from "../model/errors.ts"
import { AuthFeedback } from "./AuthFeedback"

export function SignInForm({ email, onSwitch }: { email: string; onSwitch: (mode: "forgot_password" | "request_access", email: string) => void }) {
  const [showPassword, setShowPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const signInForm = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    mode: "onBlur",
    defaultValues: { email, password: "" },
  })

  const onSignInSubmit = async (values: SignInValues) => {
    setFormError(null)

    if (!isSupabaseConfigured) {
      setFormError(authNotConfigured)
      return
    }

    try {
      const res = await signInWithEmail(values.email, values.password)
      if (!res.ok) {
        setFormError(res.message)
      }
    } catch {
      setFormError(
        "Unable to reach the authentication service. Check your connection and try again.",
      )
    }
  }

  const isBusy = signInForm.formState.isSubmitting

  return (
    <>
      <AuthFeedback formError={formError} />
      <form onSubmit={signInForm.handleSubmit(onSignInSubmit)} noValidate>
        <FieldGroup className="gap-5">
          <Field
            data-invalid={
              Boolean(signInForm.formState.errors.email) || undefined
            }
          >
            <FieldLabel htmlFor="login-email">Email</FieldLabel>
            <Input
              id="login-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoFocus
              placeholder="name@clinic.example"
              className="h-11 md:h-10 px-3"
              disabled={isBusy}
              aria-invalid={Boolean(signInForm.formState.errors.email)}
              aria-describedby={
                signInForm.formState.errors.email
                  ? "login-email-error"
                  : undefined
              }
              {...signInForm.register("email")}
            />
            {signInForm.formState.errors.email && (
              <FieldError id="login-email-error">
                {signInForm.formState.errors.email.message}
              </FieldError>
            )}
          </Field>

          <Field
            data-invalid={
              Boolean(signInForm.formState.errors.password) || undefined
            }
          >
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="login-password">Password</FieldLabel>
              <button
                type="button"
                onClick={() => onSwitch("forgot_password", signInForm.getValues("email"))}
                disabled={isBusy}
                className="text-xs font-medium text-muted-foreground transition-colors hover:text-primary focus-visible:text-primary focus-visible:outline-none focus-visible:underline cursor-pointer disabled:pointer-events-none disabled:opacity-50"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                className="h-11 md:h-10 pl-3 pr-10"
                disabled={isBusy}
                aria-invalid={Boolean(
                  signInForm.formState.errors.password,
                )}
                aria-describedby={
                  signInForm.formState.errors.password
                    ? "login-password-error"
                    : undefined
                }
                {...signInForm.register("password")}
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
                className="absolute right-1 top-1/2 -translate-y-1/2 size-8 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </Button>
            </div>
            {signInForm.formState.errors.password && (
              <FieldError id="login-password-error">
                {signInForm.formState.errors.password.message}
              </FieldError>
            )}
          </Field>

          <Button
            type="submit"
            className="h-11 md:h-10 w-full"
            disabled={isBusy}
            aria-busy={isBusy}
          >
            {isBusy ? (
              <>
                <Spinner data-icon="inline-start" aria-hidden="true" />
                <span>Signing in...</span>
              </>
            ) : (
              <span>Sign in</span>
            )}
          </Button>

          <div className="border-t border-border pt-4 text-center">
            <span className="text-xs text-muted-foreground">
              Need staff access?{" "}
            </span>
            <button
              type="button"
              onClick={() => onSwitch("request_access", signInForm.getValues("email"))}
              disabled={isBusy}
              className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:underline cursor-pointer disabled:pointer-events-none disabled:opacity-50"
            >
              Request access
            </button>
          </div>
        </FieldGroup>
      </form>
    </>
  )
}
