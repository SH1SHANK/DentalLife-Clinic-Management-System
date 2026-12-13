import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react"
import { useForm } from "react-hook-form"
import { setupSchema, type SetupValues } from "../model/forms.ts"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Spinner } from "@/shared/ui/primitives/spinner"
import {
  completeInvitedAccountSetup,
  verifyInviteLink,
} from "../api/auth.ts"
import { AuthShell } from "../components/AuthShell"
import { GoogleSignInButton } from "../components/GoogleSignInButton"
import { isSupabaseConfigured } from "@/shared/config/env"

interface CreateAccountPageProps {
  userEmail?: string | null
  initialFullName?: string | null
  initialDesignation?: string | null
  assignedRole?: string | null
  onCompleted: () => void
  onBackToLogin: () => void
}

export function CreateAccountPage({
  userEmail,
  initialFullName,
  initialDesignation,
  assignedRole,
  onCompleted,
  onBackToLogin,
}: CreateAccountPageProps) {
  const invitation = React.useRef<ReturnType<typeof verifyInviteLink> | null>(null)
  const mounted = React.useRef(false)
  const completionTimer = React.useRef<number>(undefined)
  const [verifying, setVerifying] = React.useState(isSupabaseConfigured)
  const [linkError, setLinkError] = React.useState<string | null>(
    isSupabaseConfigured ? null : "Authentication is not configured.",
  )
  const [formError, setFormError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState(false)
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirm, setShowConfirm] = React.useState(false)
  const [resolvedEmail, setResolvedEmail] = React.useState<string | null>(
    userEmail ?? null,
  )

  const form = useForm<SetupValues>({
    resolver: zodResolver(setupSchema),
    mode: "onBlur",
    defaultValues: {
      fullName: initialFullName ?? "",
      phone: "",
      designation: initialDesignation ?? "",
      password: "",
      confirmPassword: "",
    },
  })

  React.useEffect(() => {
    if (initialFullName && !form.getValues("fullName")) {
      form.setValue("fullName", initialFullName)
    }
    if (initialDesignation && !form.getValues("designation")) {
      form.setValue("designation", initialDesignation)
    }
  }, [form, initialDesignation, initialFullName])

  React.useEffect(() => {
    if (!isSupabaseConfigured) return
    mounted.current = true

    const verifyInvite = async () => {
      try {
        invitation.current ??= verifyInviteLink(window.location.search, window.location.hash)
        const res = await invitation.current
        if (!mounted.current) return
        if (!res.ok) {
          setLinkError(res.message)
        } else {
          setResolvedEmail(res.email)
        }
      } catch {
        if (mounted.current) {
          setLinkError("Unable to verify your invitation link.")
        }
      } finally {
        if (mounted.current) {
          setVerifying(false)
        }
      }
    }

    void verifyInvite()
    return () => {
      mounted.current = false
      window.cancelAnimationFrame(completionTimer.current ?? 0)
    }
  }, [])

  const onSubmit = async (values: SetupValues) => {
    if (!isSupabaseConfigured) return
    setFormError(null)
    try {
      const res = await completeInvitedAccountSetup({
        fullName: values.fullName,
        phone: values.phone,
        designation: values.designation,
        password: values.password,
        invitedEmail: resolvedEmail,
      })
      if (!mounted.current) return
      if (!res.ok) {
        setFormError(res.message)
        return
      }

      setSuccess(true)
      // Hand off on the next frame after the success state paints; the
      // security-relevant ordering (password -> setup RPC -> navigation)
      // is already complete, so no timed delay is needed.
      completionTimer.current = window.requestAnimationFrame(() => {
        onCompleted()
      })
    } catch {
      if (mounted.current) setFormError("Unable to complete account setup. Please try again.")
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Set your password and complete your clinic profile."
    >
          {verifying ? (
            <div className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
              <Spinner aria-hidden="true" />
              <span>Verifying your invitation…</span>
            </div>
          ) : linkError ? (
            <div className="space-y-4">
              <Alert variant="destructive">
                <AlertCircle aria-hidden="true" />
                <AlertDescription>{linkError}</AlertDescription>
              </Alert>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={onBackToLogin}
              >
                <ArrowLeft aria-hidden="true" />
                Back to sign in
              </Button>
            </div>
          ) : success ? (
            <Alert className="border-success bg-success-soft text-success-text">
              <CheckCircle2 aria-hidden="true" />
              <AlertDescription className="text-success-text">
                Account setup complete. Opening DentalLife…
              </AlertDescription>
            </Alert>
          ) : (
            <form onSubmit={(event) => void form.handleSubmit(onSubmit)(event)} noValidate>
              {formError && (
                <Alert variant="destructive" className="mb-5">
                  <AlertCircle aria-hidden="true" />
                  <AlertDescription>{formError}</AlertDescription>
                </Alert>
              )}

              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-sm">
                <span className="truncate font-medium text-foreground">
                  {resolvedEmail ?? "Invited account"}
                </span>
                <Badge variant="secondary">
                  <ShieldCheck aria-hidden="true" />
                  {assignedRole === "admin" ? "Admin" : "Staff"}
                </Badge>
              </div>

              <FieldGroup className="gap-4">
                <Field
                  data-invalid={
                    Boolean(form.formState.errors.fullName) || undefined
                  }
                >
                  <FieldLabel htmlFor="setup-full-name">Full name</FieldLabel>
                  <Input
                    id="setup-full-name"
                    type="text"
                    autoComplete="name"
                    className="h-11 md:h-10 px-3"
                    disabled={form.formState.isSubmitting}
                    {...form.register("fullName")}
                  />
                  {form.formState.errors.fullName && (
                    <FieldError>
                      {form.formState.errors.fullName.message}
                    </FieldError>
                  )}
                </Field>

                <Field
                  data-invalid={
                    Boolean(form.formState.errors.phone) || undefined
                  }
                >
                  <FieldLabel htmlFor="setup-phone">
                    Phone (optional)
                  </FieldLabel>
                  <Input
                    id="setup-phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+91 98765 43210"
                    className="h-11 md:h-10 px-3"
                    disabled={form.formState.isSubmitting}
                    {...form.register("phone")}
                  />
                  {form.formState.errors.phone && (
                    <FieldError>
                      {form.formState.errors.phone.message}
                    </FieldError>
                  )}
                </Field>

                <Field
                  data-invalid={
                    Boolean(form.formState.errors.designation) || undefined
                  }
                >
                  <FieldLabel htmlFor="setup-designation">
                    Designation (optional)
                  </FieldLabel>
                  <Input
                    id="setup-designation"
                    type="text"
                    placeholder="Receptionist"
                    className="h-11 md:h-10 px-3"
                    disabled={form.formState.isSubmitting}
                    {...form.register("designation")}
                  />
                </Field>

                <Field
                  data-invalid={
                    Boolean(form.formState.errors.password) || undefined
                  }
                >
                  <FieldLabel htmlFor="setup-password">Password</FieldLabel>
                  <div className="relative">
                    <Input
                      id="setup-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      className="h-11 md:h-10 pl-3 pr-10"
                      disabled={form.formState.isSubmitting}
                      {...form.register("password")}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-1 top-1/2 -translate-y-1/2 size-8 text-muted-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  {form.formState.errors.password && (
                    <FieldError>
                      {form.formState.errors.password.message}
                    </FieldError>
                  )}
                </Field>

                <Field
                  data-invalid={
                    Boolean(form.formState.errors.confirmPassword) || undefined
                  }
                >
                  <FieldLabel htmlFor="setup-confirm">
                    Confirm password
                  </FieldLabel>
                  <div className="relative">
                    <Input
                      id="setup-confirm"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      className="h-11 md:h-10 pl-3 pr-10"
                      disabled={form.formState.isSubmitting}
                      {...form.register("confirmPassword")}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setShowConfirm((p) => !p)}
                      aria-label={
                        showConfirm ? "Hide password" : "Show password"
                      }
                      className="absolute right-1 top-1/2 -translate-y-1/2 size-8 text-muted-foreground"
                    >
                      {showConfirm ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  {form.formState.errors.confirmPassword && (
                    <FieldError>
                      {form.formState.errors.confirmPassword.message}
                    </FieldError>
                  )}
                </Field>

                <Button
                  type="submit"
                  className="h-11 md:h-10 w-full"
                  disabled={form.formState.isSubmitting}
                >
                  {form.formState.isSubmitting ? (
                    <>
                      <Spinner data-icon="inline-start" aria-hidden="true" />
                      <span>Completing setup…</span>
                    </>
                  ) : (
                    <span>Complete setup</span>
                  )}
                </Button>

                <div className="relative my-1 flex items-center py-1">
                  <div className="grow border-t border-gray-200" />
                  <span className="mx-3 shrink text-xs text-gray-400">or</span>
                  <div className="grow border-t border-gray-200" />
                </div>

                <GoogleSignInButton label="Sign up with Google" disabled />
              </FieldGroup>
            </form>
          )}
    </AuthShell>
  )
}
