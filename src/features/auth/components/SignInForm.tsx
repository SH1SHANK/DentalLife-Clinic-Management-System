import { useCallback, useEffect, useRef, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Eye, EyeOff, KeyRound } from "lucide-react"
import { useForm } from "react-hook-form"
import { isSupabaseConfigured } from "@/shared/config/env"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import {
  classifyPasskeyError,
  isConditionalMediationSupported,
  isPasskeySupported,
  signInWithEmail,
  signInWithGoogle,
  signInWithPasskey,
} from "../api/auth.ts"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { signInSchema, type SignInValues } from "../model/forms.ts"
import { authNotConfigured } from "../model/errors.ts"
import { isEmbeddedBrowserNow } from "@/shared/lib/embedded-browser"
import { AuthFeedback } from "./AuthFeedback"
import { GoogleSignInButton } from "./GoogleSignInButton"

export function SignInForm({ email, onSwitch }: { email: string; onSwitch: (mode: "forgot_password" | "request_access", email: string) => void }) {
  const [showPassword, setShowPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [passkeyBusy, setPasskeyBusy] = useState(false)
  const passkeyAvailable = isPasskeySupported()
  // Synchronous double-tap guard: state alone races before re-render.
  const googleInFlightRef = useRef(false)
  const [embeddedBrowser] = useState(() => isEmbeddedBrowserNow())

  // Conditional-mediation ceremony: at most one runs at a time, and
  // every other sign-in path aborts it first (never two ceremonies).
  const conditionalAbortRef = useRef<AbortController | null>(null)
  const conditionalPromiseRef = useRef<Promise<void> | null>(null)
  const explicitAbortRef = useRef<AbortController | null>(null)
  const conditionalRestartRef = useRef(0)
  const mountedRef = useRef(true)

  const abortConditional = useCallback(() => {
    conditionalAbortRef.current?.abort()
    conditionalAbortRef.current = null
  }, [])

  const startConditionalSignIn = useCallback(async () => {
    for (;;) {
      const controller = new AbortController()
      conditionalAbortRef.current = controller
      let outcome: Awaited<ReturnType<typeof signInWithPasskey>>
      try {
        outcome = await signInWithPasskey({
          mediation: "conditional",
          signal: controller.signal,
        })
      } catch (err) {
        if (conditionalAbortRef.current === controller) {
          conditionalAbortRef.current = null
        }
        if (!mountedRef.current || classifyPasskeyError(err) === "cancelled") {
          return
        }
        if (
          classifyPasskeyError(err) === "expired" &&
          conditionalRestartRef.current === 0
        ) {
          conditionalRestartRef.current += 1
          continue
        }
        return
      }
      if (conditionalAbortRef.current === controller) {
        conditionalAbortRef.current = null
      }
      if (!mountedRef.current) return
      if (outcome.ok) {
        reportTelemetryEvent("passkey_signin_completed", {
          mediation: "conditional",
        })
        return
      }
      const kind =
        outcome.errorKind ?? classifyPasskeyError({ message: outcome.message })
      if (kind === "cancelled") return
      if (kind === "expired" && conditionalRestartRef.current === 0) {
        conditionalRestartRef.current += 1
        continue
      }
      return
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    if (!isSupabaseConfigured || !isPasskeySupported()) return
    let cancelled = false
    void (async () => {
      const available = await isConditionalMediationSupported()
      if (cancelled || !mountedRef.current || !available) return
      conditionalPromiseRef.current = startConditionalSignIn()
    })()
    return () => {
      cancelled = true
      mountedRef.current = false
      abortConditional()
      explicitAbortRef.current?.abort()
      explicitAbortRef.current = null
    }
  }, [abortConditional, startConditionalSignIn])

  const signInForm = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { email, password: "" },
  })

  const onSignInSubmit = async (values: SignInValues) => {
    // Duplicate submits are covered by RHF isSubmitting + the disabled
    // submit button; a concurrent duplicate sign-in attempt is harmless
    // (the auth endpoint is idempotent for identical credentials).
    abortConditional()
    setFormError(null)
      if (!isSupabaseConfigured) {
        setFormError(authNotConfigured)
        return
      }
      try {
        const res = await signInWithEmail(values.email, values.password)
        if (!res.ok) {
          setFormError(res.message)
          // Never retain a rejected password in the form; the email (not
          // sensitive) stays for correction.
          signInForm.setValue("password", "")
          signInForm.setFocus("password")
        }
      } catch {
        setFormError(
          "Unable to reach the authentication service. Check your connection and try again.",
        )
        signInForm.setValue("password", "")
      }
  }

  const isBusy = signInForm.formState.isSubmitting || googleBusy || passkeyBusy

  const handleGoogleSignIn = async () => {
    if (isBusy || googleInFlightRef.current) return
    googleInFlightRef.current = true
    setFormError(null)
    if (!isSupabaseConfigured) {
      setFormError(authNotConfigured)
      return
    }
    setGoogleBusy(true)
    abortConditional()
    try {
      const typedEmail = signInForm.getValues("email")?.trim()
      const userTypedEmail = signInForm.formState.dirtyFields.email === true
      const res = await signInWithGoogle(undefined, {
        prompt: "select_account",
        // Only an email typed in this session becomes a login hint;
        // a prefilled (remembered/reauth) address stays local.
        loginHint: userTypedEmail && typedEmail ? typedEmail : undefined,
      })
      if (!res.ok) {
        setFormError(res.message)
        setGoogleBusy(false)
        googleInFlightRef.current = false
      }
    } catch {
      setFormError("Unable to start Google sign-in. Please try again.")
      setGoogleBusy(false)
      googleInFlightRef.current = false
    }
  }

  const handlePasskeySignIn = async () => {
    if (isBusy) return
    // Let any conditional ceremony fully settle before starting
    // the explicit one — never two WebAuthn requests at once.
    abortConditional()
    await conditionalPromiseRef.current?.catch(() => undefined)
    conditionalPromiseRef.current = null
    setFormError(null)
    if (!isSupabaseConfigured) {
      setFormError(authNotConfigured)
      return
    }
    setPasskeyBusy(true)
    const explicitController = new AbortController()
    explicitAbortRef.current = explicitController
    try {
      const res = await signInWithPasskey({ signal: explicitController.signal })
      if (!res.ok) {
        setFormError(res.message)
      } else {
        reportTelemetryEvent("passkey_signin_completed", {
          mediation: "explicit",
        })
      }
    } catch {
      setFormError("Unable to sign in with passkey. Please try again.")
    } finally {
      setPasskeyBusy(false)
    }
  }

  return (
    <>
      <AuthFeedback formError={formError} />
      <form onSubmit={signInForm.handleSubmit(onSignInSubmit)} noValidate>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="login-email">Email</FieldLabel>
            <Input
              id="login-email"
              type="email"
              inputMode="email"
              autoComplete="username webauthn"
              autoFocus
              placeholder="name@clinic.example"
              disabled={isBusy}
              aria-invalid={Boolean(signInForm.formState.errors.email)}
              aria-describedby={
                signInForm.formState.errors.email
                  ? "login-email-error"
                  : undefined
              }
              {...signInForm.register("email")}
            />
            {signInForm.formState.errors.email?.message ? (
              <FieldError id="login-email-error">
                {signInForm.formState.errors.email.message}
              </FieldError>
            ) : null}
          </Field>

          <Field>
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
                className="pr-11"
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
                className="absolute right-0.5 top-1/2 -translate-y-1/2 size-9 text-muted-foreground hover:bg-transparent hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </Button>
            </div>
            {signInForm.formState.errors.password?.message ? (
              <FieldError id="login-password-error">
                {signInForm.formState.errors.password.message}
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
                    <span>Signing in...</span>
                  ) : (
                    <span>Sign in</span>
                  )}
          </Button>

          <div className="relative my-1 flex items-center py-1">
            <div className="grow border-t border-border" />
            <span className="mx-3 shrink text-xs text-text-muted">or</span>
            <div className="grow border-t border-border" />
          </div>

          {embeddedBrowser && (
            <p role="note" className="text-sm leading-relaxed text-text-muted">
              Google sign-in may not work inside this app's browser.
              Open this page in your phone browser, or sign in with
              email and password instead.
            </p>
          )}
          <div className="flex flex-col gap-2.5">
            <GoogleSignInButton
              label="Sign in with Google"
              disabled={isBusy}
              loading={googleBusy}
              onClick={() => void handleGoogleSignIn()}
            />
            {passkeyAvailable && (
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                loading={passkeyBusy}
                onClick={() => void handlePasskeySignIn()}
                className="h-10 w-full justify-center gap-2 bg-white text-gray-800 hover:bg-gray-50"
              >
                {!passkeyBusy && <KeyRound className="size-4 shrink-0" aria-hidden="true" />}
                <span>{passkeyBusy ? "Verifying passkey…" : "Sign in with a passkey"}</span>
              </Button>
            )}
          </div>

          <div className="border-t border-border pt-4 text-center">
            <span className="text-meta text-muted-foreground">
              Need staff access?{" "}
            </span>
            <button
              type="button"
              onClick={() => onSwitch("request_access", signInForm.getValues("email"))}
              disabled={isBusy}
              className="inline-flex items-center py-1 pointer-coarse:min-h-11 text-meta font-medium text-primary hover:underline focus-visible:outline-none focus-visible:underline cursor-pointer disabled:pointer-events-none disabled:opacity-50"
            >
              Request access
            </button>
            <p className="mt-1 text-meta leading-relaxed text-muted-foreground">
              Invited by your clinic administrator? Use the invitation link
              from your email or messages to set up your account — you do
              not need to request access separately.
            </p>
          </div>
        </FieldGroup>
      </form>
    </>
  )
}
