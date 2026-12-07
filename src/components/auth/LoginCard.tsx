import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"

export type AuthMode =
  | "sign_in"
  | "forgot_password"
  | "update_password"
  | "request_access"

const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your email address.")
    .email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
})

const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your email address.")
    .email("Enter a valid email address."),
})

const updatePasswordSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  })

const requestAccessSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Full name must be 120 characters or fewer."),
  email: z
    .string()
    .trim()
    .min(1, "Enter your email address.")
    .email("Enter a valid email address."),
  designation: z
    .string()
    .trim()
    .max(100, "Designation must be 100 characters or fewer.")
    .optional(),
})

type SignInValues = z.infer<typeof signInSchema>
type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>
type UpdatePasswordValues = z.infer<typeof updatePasswordSchema>
type RequestAccessValues = z.infer<typeof requestAccessSchema>

function mapAuthError(message: string, status?: number): string {
  const normalized = message.toLowerCase()
  if (
    status === 429 ||
    normalized.includes("too many requests") ||
    normalized.includes("rate limit")
  ) {
    return "Too many sign-in attempts. Wait a moment and try again."
  }
  if (
    normalized.includes("invalid login credentials") ||
    normalized.includes("invalid_credentials")
  ) {
    return "The email or password is incorrect."
  }
  if (normalized.includes("banned")) {
    return "This account has been deactivated. Contact the clinic administrator."
  }
  if (normalized.includes("network") || normalized.includes("fetch")) {
    return "Unable to reach the authentication service. Check your connection and try again."
  }
  return "Unable to sign in right now. Please try again."
}

function BrandLockup({ inverted = false }: { inverted?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img
        src="/brand%20assets/logo-no-bg.webp"
        alt="DentalLife"
        width={32}
        height={32}
        className="size-8 shrink-0 rounded-md object-contain"
      />
      <span
        className={
          inverted
            ? "font-heading text-xl font-bold tracking-[-0.02em] text-[var(--color-on-brand-tertiary)]"
            : "font-heading text-xl font-bold tracking-[-0.02em] text-foreground"
        }
      >
        DentalLife
      </span>
    </div>
  )
}

interface LoginCardProps {
  initialMode?: AuthMode
  onPasswordUpdated?: () => void
}

export function LoginCard({
  initialMode = "sign_in",
  onPasswordUpdated,
}: LoginCardProps) {
  const [mode, setMode] = React.useState<AuthMode>(initialMode)
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null)

  const signInForm = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    mode: "onBlur",
    defaultValues: { email: "", password: "" },
  })

  const forgotForm = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: "onBlur",
    defaultValues: { email: "" },
  })

  const updateForm = useForm<UpdatePasswordValues>({
    resolver: zodResolver(updatePasswordSchema),
    mode: "onBlur",
    defaultValues: { password: "", confirmPassword: "" },
  })

  const requestForm = useForm<RequestAccessValues>({
    resolver: zodResolver(requestAccessSchema),
    mode: "onBlur",
    defaultValues: { fullName: "", email: "", designation: "" },
  })

  React.useEffect(() => {
    setMode(initialMode)
  }, [initialMode])

  const switchMode = (next: AuthMode) => {
    setFormError(null)
    setInfoMessage(null)
    setShowPassword(false)
    setShowConfirmPassword(false)
    signInForm.clearErrors()
    forgotForm.clearErrors()
    updateForm.clearErrors()
    requestForm.clearErrors()
    if (next === "forgot_password") {
      forgotForm.setValue("email", signInForm.getValues("email"))
    }
    if (next === "request_access" && signInForm.getValues("email")) {
      requestForm.setValue("email", signInForm.getValues("email"))
    }
    setMode(next)
  }

  const onSignInSubmit = async (values: SignInValues) => {
    setFormError(null)
    setInfoMessage(null)

    if (!isSupabaseConfigured || !supabase) {
      setFormError(
        "Authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment."
      )
      return
    }

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: values.email.trim(),
        password: values.password,
      })
      if (error) {
        setFormError(mapAuthError(error.message, error.status))
      }
    } catch {
      setFormError(
        "Unable to reach the authentication service. Check your connection and try again."
      )
    }
  }

  const onForgotSubmit = async (values: ForgotPasswordValues) => {
    setFormError(null)
    setInfoMessage(null)

    if (!isSupabaseConfigured || !supabase) {
      setFormError(
        "Authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment."
      )
      return
    }

    try {
      const redirectTo = `${window.location.origin}/reset-password`
      const { error } = await supabase.auth.resetPasswordForEmail(
        values.email.trim(),
        { redirectTo }
      )
      if (error && (error.status === 429 || error.message.toLowerCase().includes("rate"))) {
        setFormError("Too many requests. Wait a moment and try again.")
      } else {
        setInfoMessage(
          "If an account matches that email, a password reset link has been sent."
        )
      }
    } catch {
      setFormError(
        "Unable to reach the authentication service. Check your connection and try again."
      )
    }
  }

  const onUpdateSubmit = async (values: UpdatePasswordValues) => {
    setFormError(null)
    setInfoMessage(null)

    if (!isSupabaseConfigured || !supabase) {
      setFormError("Authentication is not configured.")
      return
    }

    try {
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      })
      if (error) {
        setFormError(mapAuthError(error.message, error.status))
      } else {
        setInfoMessage("Password updated. Returning to the clinic workspace.")
        onPasswordUpdated?.()
      }
    } catch {
      setFormError("Unable to update your password. Please try again.")
    }
  }

  const onRequestAccessSubmit = async (values: RequestAccessValues) => {
    setFormError(null)
    setInfoMessage(null)

    if (!isSupabaseConfigured || !supabase) {
      setFormError(
        "Authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment."
      )
      return
    }

    try {
      const { data, error } = await supabase.functions.invoke(
        "submit-access-request",
        {
          body: {
            full_name: values.fullName.trim(),
            email: values.email.trim(),
            designation: values.designation?.trim() || undefined,
          },
        }
      )
      if (error) {
        setFormError("Unable to submit your access request. Please try again.")
        return
      }
      requestForm.reset()
      setInfoMessage(
        (data as { message?: string } | null)?.message ||
          "Your access request has been submitted. The clinic administrator will review your request."
      )
    } catch {
      setFormError(
        "Unable to reach the service. Check your connection and try again."
      )
    }
  }

  const isBusy =
    signInForm.formState.isSubmitting ||
    forgotForm.formState.isSubmitting ||
    updateForm.formState.isSubmitting ||
    requestForm.formState.isSubmitting

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-2">
      {/* Desktop Brand Panel (lg+) */}
      <aside className="relative hidden overflow-hidden lg:flex flex-col justify-between bg-[var(--color-brand-tertiary)] p-12 text-[var(--color-on-brand-tertiary)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)",
            backgroundSize: "24px 24px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-[var(--color-on-brand-tertiary)]/[0.05] blur-3xl"
        />
        <div className="relative z-10">
          <BrandLockup inverted />
        </div>
        <div className="relative z-10 max-w-sm border-t border-[var(--color-on-brand-tertiary)]/15 pt-6">
          <p className="text-lg font-medium leading-snug tracking-[-0.01em] text-[var(--color-on-brand-tertiary)]/95">
            Patient records, treatment plans, and daily clinic scheduling.
          </p>
        </div>
      </aside>

      {/* Form Panel */}
      <main className="flex min-h-dvh flex-col justify-center px-5 py-10 sm:px-10">
        <div
          key={mode}
          className="mx-auto w-full max-w-sm animate-in fade-in slide-in-from-bottom-1 duration-200"
        >
          {/* Compact lockup below lg */}
          <div className="mb-8 lg:hidden">
            <BrandLockup />
          </div>

          <div className="mb-7">
            <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-foreground">
              {mode === "sign_in" && "Sign in"}
              {mode === "forgot_password" && "Reset password"}
              {mode === "update_password" && "Set new password"}
              {mode === "request_access" && "Request access"}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {mode === "sign_in" &&
                "Enter your credentials to open the clinic workspace."}
              {mode === "forgot_password" &&
                "Enter your email to receive a password reset link."}
              {mode === "update_password" &&
                "Choose a new password for your clinic account."}
              {mode === "request_access" &&
                "Submit your details for clinic administrator approval."}
            </p>
          </div>

          {formError && (
            <Alert
              variant="destructive"
              className="mb-5 animate-in fade-in duration-150"
            >
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          {infoMessage && (
            <Alert className="mb-5 border-success bg-success-soft text-success-text animate-in fade-in duration-150">
              <CheckCircle2 aria-hidden="true" />
              <AlertDescription className="text-success-text">
                {infoMessage}
              </AlertDescription>
            </Alert>
          )}

          {mode === "sign_in" && (
            <form
              onSubmit={signInForm.handleSubmit(onSignInSubmit)}
              noValidate
            >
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
                      onClick={() => switchMode("forgot_password")}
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
                        signInForm.formState.errors.password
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
                    onClick={() => switchMode("request_access")}
                    disabled={isBusy}
                    className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:underline cursor-pointer disabled:pointer-events-none disabled:opacity-50"
                  >
                    Request access
                  </button>
                </div>
              </FieldGroup>
            </form>
          )}

          {mode === "request_access" && infoMessage && (
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-10 w-full"
              onClick={() => switchMode("sign_in")}
            >
              <ArrowLeft data-icon="inline-start" aria-hidden="true" />
              Back to sign in
            </Button>
          )}

          {mode === "request_access" && !infoMessage && (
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
                    aria-invalid={Boolean(requestForm.formState.errors.fullName)}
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
                      requestForm.formState.errors.designation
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
                    onClick={() => switchMode("sign_in")}
                    disabled={isBusy}
                  >
                    <ArrowLeft data-icon="inline-start" aria-hidden="true" />
                    Back to sign in
                  </Button>
                </div>
              </FieldGroup>
            </form>
          )}

          {mode === "forgot_password" && (
            <form
              onSubmit={forgotForm.handleSubmit(onForgotSubmit)}
              noValidate
            >
              <FieldGroup className="gap-5">
                <Field
                  data-invalid={
                    Boolean(forgotForm.formState.errors.email) || undefined
                  }
                >
                  <FieldLabel htmlFor="reset-email">Email</FieldLabel>
                  <Input
                    id="reset-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoFocus
                    placeholder="name@clinic.example"
                    className="h-11 md:h-10 px-3"
                    disabled={isBusy}
                    aria-invalid={Boolean(forgotForm.formState.errors.email)}
                    aria-describedby={
                      forgotForm.formState.errors.email
                        ? "reset-email-error"
                        : undefined
                    }
                    {...forgotForm.register("email")}
                  />
                  {forgotForm.formState.errors.email && (
                    <FieldError id="reset-email-error">
                      {forgotForm.formState.errors.email.message}
                    </FieldError>
                  )}
                </Field>

                <div className="flex flex-col gap-2">
                  <Button
                    type="submit"
                    className="h-11 md:h-10 w-full"
                    disabled={isBusy}
                    aria-busy={isBusy}
                  >
                    {isBusy ? (
                      <>
                        <Spinner data-icon="inline-start" aria-hidden="true" />
                        <span>Sending link...</span>
                      </>
                    ) : (
                      <span>Send reset link</span>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 md:h-10 w-full text-muted-foreground"
                    onClick={() => switchMode("sign_in")}
                    disabled={isBusy}
                  >
                    <ArrowLeft data-icon="inline-start" aria-hidden="true" />
                    Back to sign in
                  </Button>
                </div>
              </FieldGroup>
            </form>
          )}

          {mode === "update_password" && (
            <form
              onSubmit={updateForm.handleSubmit(onUpdateSubmit)}
              noValidate
            >
              <FieldGroup className="gap-5">
                <Field
                  data-invalid={
                    Boolean(updateForm.formState.errors.password) || undefined
                  }
                >
                  <FieldLabel htmlFor="new-password">New password</FieldLabel>
                  <div className="relative">
                    <Input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      autoFocus
                      placeholder="At least 8 characters"
                      className="h-11 md:h-10 pl-3 pr-10"
                      disabled={isBusy}
                      aria-invalid={Boolean(
                        updateForm.formState.errors.password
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
                      className="absolute right-1 top-1/2 -translate-y-1/2 size-8 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  {updateForm.formState.errors.password && (
                    <FieldError id="new-password-error">
                      {updateForm.formState.errors.password.message}
                    </FieldError>
                  )}
                </Field>

                <Field
                  data-invalid={
                    Boolean(updateForm.formState.errors.confirmPassword) ||
                    undefined
                  }
                >
                  <FieldLabel htmlFor="confirm-password">
                    Confirm password
                  </FieldLabel>
                  <div className="relative">
                    <Input
                      id="confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Re-enter your password"
                      className="h-11 md:h-10 pl-3 pr-10"
                      disabled={isBusy}
                      aria-invalid={Boolean(
                        updateForm.formState.errors.confirmPassword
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
                      className="absolute right-1 top-1/2 -translate-y-1/2 size-8 text-muted-foreground hover:text-foreground"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  {updateForm.formState.errors.confirmPassword && (
                    <FieldError id="confirm-password-error">
                      {updateForm.formState.errors.confirmPassword.message}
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
                      <span>Updating...</span>
                    </>
                  ) : (
                    <span>Update password</span>
                  )}
                </Button>
              </FieldGroup>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
