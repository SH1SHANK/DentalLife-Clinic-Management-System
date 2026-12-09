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
import { z } from "zod"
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
} from "@/features/auth/api/clinic-auth"
import { isSupabaseConfigured } from "@/infrastructure/supabase/client"

const setupSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(120, "Full name must be 120 characters or fewer."),
    phone: z.string().trim().max(30, "Phone number is too long.").optional(),
    designation: z
      .string()
      .trim()
      .max(100, "Designation must be 100 characters or fewer.")
      .optional(),
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  })

type SetupValues = z.infer<typeof setupSchema>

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
  const [verifying, setVerifying] = React.useState(true)
  const [linkError, setLinkError] = React.useState<string | null>(null)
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
    if (!isSupabaseConfigured) {
      setLinkError("Authentication is not configured.")
      setVerifying(false)
      return
    }
    let mounted = true

    const verifyInvite = async () => {
      try {
        const res = await verifyInviteLink(
          window.location.search,
          window.location.hash,
        )
        if (!mounted) return
        if (!res.ok) {
          setLinkError(res.message)
        } else {
          setResolvedEmail(res.email)
        }
      } catch {
        if (mounted) {
          setLinkError("Unable to verify your invitation link.")
        }
      } finally {
        if (mounted) {
          setVerifying(false)
        }
      }
    }

    void verifyInvite()
    return () => {
      mounted = false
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
      })
      if (!res.ok) {
        setFormError(res.message)
        return
      }

      setSuccess(true)
      window.setTimeout(() => {
        onCompleted()
      }, 900)
    } catch {
      setFormError("Unable to complete account setup. Please try again.")
    }
  }

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden lg:flex flex-col justify-between bg-[var(--color-brand-tertiary)] p-12 text-[var(--color-on-brand-tertiary)]">
        <div className="flex items-center gap-2.5">
          <img
            src="/brand-assets/logo-no-bg.webp"
            alt="DentalLife"
            width={32}
            height={32}
            className="size-8 shrink-0 rounded-md object-contain"
          />
          <span className="font-heading text-xl font-semibold tracking-[-0.02em]">
            DentalLife
          </span>
        </div>
        <div className="max-w-sm border-t border-[var(--color-on-brand-tertiary)]/15 pt-6">
          <p className="editorial-kicker editorial-kicker--on-brand">
            Staff access
          </p>
          <p className="mt-3 font-heading text-2xl font-semibold leading-snug tracking-[-0.02em] opacity-95">
            Complete your staff account setup to access patient records and
            clinic scheduling.
          </p>
        </div>
      </aside>

      <main className="flex min-h-dvh flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <img
              src="/brand-assets/logo-no-bg.webp"
              alt="DentalLife"
              width={32}
              height={32}
              className="size-8 shrink-0 rounded-md object-contain"
            />
            <span className="font-heading text-xl font-bold tracking-[-0.02em] text-foreground">
              DentalLife
            </span>
          </div>

          <div className="mb-6">
            <h1 className="font-heading text-2xl font-semibold tracking-[-0.02em] text-foreground">
              Create your account
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Set your password and complete your clinic profile.
            </p>
          </div>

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
            <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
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
              </FieldGroup>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
