import { useCallback, useEffect, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  KeyRound,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react"
import { isSupabaseConfigured } from "@/shared/config/env"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldGroup, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { useAuth } from "../providers/auth-context.ts"
import { signInWithEmail, signInWithGoogle } from "../api/auth.ts"
import { acceptInvitation, signUpForInvitation, validateInvitation } from "../api/invitations.ts"
import { AuthShell } from "../components/AuthShell"
import { AuthFeedback } from "../components/AuthFeedback"
import { GoogleSignInButton } from "../components/GoogleSignInButton"

const TOKEN_STORAGE_KEY = "dentallife:invite-token"

type Preview =
  | { status: "loading" }
  | { status: "error" }
  | { status: "invalid" | "expired" | "revoked" | "accepted" }
  | {
      status: "ready"
      recipientName: string
      role: string
      expiresAt: string
      clinicName: string
      inviterName: string | null
      message: string | null
    }

function readInitialToken(search: string): string | null {
  const fromUrl = new URLSearchParams(search).get("token")
  if (fromUrl) return fromUrl
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

function roleLabel(role: string): string {
  return role === "admin" ? "Administrator" : "Staff member"
}

function formatExpiry(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  })
}

/**
 * Invitation landing + onboarding (Pass II overhaul).
 *
 * The token is read once, immediately scrubbed from the address bar, and
 * kept only in tab-scoped sessionStorage so the Google/email confirmation
 * round-trips can recover it. Opening the link never consumes the
 * invitation; consumption happens only in accept_clinic_invitation after
 * verified identity, inside one database transaction.
 */
export function InviteAcceptPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const auth = useAuth()
  const [token] = useState<string | null>(() => {
    const value = readInitialToken(location.search)
    return value && /^[0-9a-f]{64}$/.test(value) ? value : null
  })
  const [preview, setPreview] = useState<Preview>(() =>
    token ? { status: "loading" } : { status: "invalid" },
  )
  const [mode, setMode] = useState<"create" | "signin">("create")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmEmailSent, setConfirmEmailSent] = useState(false)
  const [acceptedRole, setAcceptedRole] = useState<string | null>(null)

  // Scrub the token from the address bar and persist it tab-locally for
  // the OAuth / email-confirmation round-trips (mount-once side effect).
  useEffect(() => {
    if (!token) return
    try {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
    } catch {
      // storage unavailable — in-memory copy still works for this mount
    }
    const params = new URLSearchParams(window.location.search)
    if (params.has("token")) {
      params.delete("token")
      const qs = params.toString()
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const validate = useCallback(async (value: string) => {
    try {
      const result = await validateInvitation(value)
      if (result.reason === "ok") {
        setPreview({
          status: "ready",
          recipientName: result.recipientName,
          role: result.role,
          expiresAt: result.expiresAt,
          clinicName: result.clinicName,
          inviterName: result.inviterName,
          message: result.message,
        })
      } else {
        setPreview({ status: result.reason })
      }
    } catch {
      setPreview({ status: "error" })
    }
  }, [])

  useEffect(() => {
    // Mount-time fetch of the invitation preview (external system sync).
    if (token) void validate(token)
  }, [token, validate])

  const signedInEmail =
    auth.state.status === "ready"
      ? auth.email
      : auth.state.status === "blocked" || auth.state.status === "recovery"
        ? auth.email
        : null
  const isSignedIn = auth.state.status === "ready" || auth.state.status === "blocked"

  async function handleAcceptInvitation() {
    if (!token) return
    setBusy(true)
    setFormError(null)
    try {
      const { role } = await acceptInvitation(token)
      try {
        window.sessionStorage.removeItem(TOKEN_STORAGE_KEY)
      } catch {
        // ignore
      }
      setAcceptedRole(role)
      await auth.refreshAccess().catch(() => undefined)
    } catch (err) {
      const message = err instanceof Error ? err.message : ""
      if (/already a clinic member/i.test(message)) {
        setFormError("You are already a clinic member. Sign in to continue to the workspace.")
      } else if (/email address this invitation was sent to/i.test(message)) {
        setFormError("This invitation was sent to a different email address. Continue with the invited email, or sign out and use that account.")
      } else if (/deactivated/i.test(message)) {
        setFormError("Your clinic membership is deactivated. Contact your clinic administrator.")
      } else if (/expired|revoked|already been used|no longer valid/i.test(message)) {
        setFormError(message)
        void validate(token)
      } else {
        setFormError("We couldn't complete activation. Check your connection and try again.")
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleCreateAccount(event: React.FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!isSupabaseConfigured) {
      setFormError("Authentication is not configured.")
      return
    }
    const trimmedEmail = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail)) {
      setFormError("Enter a valid email address — use the email this invitation was sent to.")
      return
    }
    if (password.length < 8) {
      setFormError("Password must be at least 8 characters.")
      return
    }
    if (password !== confirmPassword) {
      setFormError("Passwords do not match.")
      return
    }
    setBusy(true)
    try {
      const { hasSession } = await signUpForInvitation(trimmedEmail, password)
      if (!hasSession) setConfirmEmailSent(true)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not create your account. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function handleSignIn(event: React.FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!isSupabaseConfigured) {
      setFormError("Authentication is not configured.")
      return
    }
    setBusy(true)
    const result = await signInWithEmail(email.trim().toLowerCase(), password)
    setBusy(false)
    if (!result.ok) {
      setFormError(result.message)
    }
  }

  async function handleGoogle() {
    setFormError(null)
    setBusy(true)
    const target = token
      ? `${window.location.origin}/invite/accept?token=${token}`
      : `${window.location.origin}/invite/accept`
    const result = await signInWithGoogle(target)
    setBusy(false)
    if (!result.ok) setFormError(result.message)
  }

  async function handleSwitchAccount() {
    await auth.signOut().catch(() => undefined)
    setMode("signin")
  }

  // ---- terminal states -------------------------------------------------
  if (acceptedRole) {
    return (
      <AuthShell title="Welcome aboard" subtitle={`Your ${roleLabel(acceptedRole).toLowerCase()} membership is active.`}>
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-surface-low/60 px-4 py-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-text">
              <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-success-text" />
              Membership activated
            </p>
            <p className="mt-2 text-sm leading-relaxed text-text-muted">
              You can now enter the clinic workspace. You may optionally add a
              passkey later in Profile → Security &amp; Devices.
            </p>
          </div>
          <Button type="button" variant="primary" className="h-11 w-full pointer-coarse:h-12" onClick={() => navigate("/today", { replace: true })}>
            Enter workspace
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" className="h-10 w-full text-muted-foreground" onClick={() => navigate("/profile?tab=security", { replace: true })}>
            <KeyRound data-icon="inline-start" aria-hidden="true" />
            Add a passkey (optional)
          </Button>
        </div>
      </AuthShell>
    )
  }

  if (preview.status === "invalid" || preview.status === "expired" || preview.status === "revoked" || preview.status === "accepted") {
    const copy = {
      invalid: {
        icon: AlertTriangle,
        title: "Invitation link isn't valid",
        body: "This link doesn't match an invitation. It may have been copied incompletely — check the full link from your administrator, or sign in below.",
      },
      expired: {
        icon: Clock3,
        title: "Invitation expired",
        body: "This invitation link has expired. Ask your clinic administrator to generate a replacement link.",
      },
      revoked: {
        icon: ShieldCheck,
        title: "Invitation revoked",
        body: "This invitation has been revoked. Ask your clinic administrator to generate a new link if you still need access.",
      },
      accepted: {
        icon: CheckCircle2,
        title: "Invitation already used",
        body: "This invitation has already been accepted. Sign in with your account to continue to the workspace.",
      },
    }[preview.status]
    const Icon = copy.icon
    return (
      <AuthShell title={copy.title} subtitle="DentalLife clinic invitation">
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-surface-low/60 px-4 py-4">
            <p className="flex items-start gap-2 text-sm leading-relaxed text-text-muted">
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-text" />
              <span>{copy.body}</span>
            </p>
          </div>
          <Button type="button" variant="primary" className="h-11 w-full pointer-coarse:h-12" onClick={() => navigate("/login", { replace: true })}>
            Go to sign in
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" className="h-10 w-full text-muted-foreground" onClick={() => navigate("/login", { replace: true })}>
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            Back to sign in — request access there if needed
          </Button>
        </div>
      </AuthShell>
    )
  }

  if (preview.status === "error") {
    return (
      <AuthShell title="Accept invitation" subtitle="We couldn't verify this link just now.">
        <div className="space-y-4">
          <AuthFeedback formError="Check your connection and try again." infoMessage={null} />
          <Button
            type="button"
            variant="primary"
            className="h-11 w-full pointer-coarse:h-12"
            disabled={!token}
            onClick={() => {
              if (!token) return
              setPreview({ status: "loading" })
              void validate(token)
            }}
          >
            Try again
          </Button>
          <Button type="button" variant="ghost" className="h-10 w-full text-muted-foreground" onClick={() => navigate("/login", { replace: true })}>
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            Back to sign in
          </Button>
        </div>
      </AuthShell>
    )
  }

  const ready = preview.status === "ready" ? preview : null

  return (
    <AuthShell
      title="Accept invitation"
      subtitle={ready ? `Join ${ready.clinicName} on DentalLife` : "Verifying your invitation…"}
      kicker={ready ? `${roleLabel(ready.role)} invitation` : undefined}
    >
      <div className="space-y-4">
        <AuthFeedback formError={formError} infoMessage={null} />

        {ready ? (
          <div className="rounded-lg border border-border bg-surface-low/60 px-4 py-3 text-sm leading-relaxed text-text-muted">
            <p>
              <span className="font-medium text-text">{ready.recipientName}</span> was invited
              {ready.inviterName ? <> by <span className="font-medium text-text">{ready.inviterName}</span></> : null}{" "}
              to join <span className="font-medium text-text">{ready.clinicName}</span> as{" "}
              <span className="font-medium text-text">{roleLabel(ready.role)}</span>.
            </p>
            {ready.message ? <p className="mt-2">{ready.message}</p> : null}
            <p className="mt-2 flex items-center gap-1.5 text-xs">
              <Clock3 aria-hidden="true" className="size-3.5 shrink-0" />
              Expires {formatExpiry(ready.expiresAt)} (clinic time)
            </p>
          </div>
        ) : (
          <p className="text-sm text-text-muted">Checking your invitation link…</p>
        )}

        {confirmEmailSent ? (
          <div className="rounded-lg border border-border bg-surface-low/60 px-4 py-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-text">
              <Mail aria-hidden="true" className="size-4 shrink-0" />
              Confirm your email
            </p>
            <p className="mt-2 text-sm leading-relaxed text-text-muted">
              We sent a confirmation link to <span className="font-medium text-text">{email.trim().toLowerCase()}</span>.
              Open it, then return here to finish accepting your invitation.
            </p>
          </div>
        ) : isSignedIn ? (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-text-muted">
              You are signed in as <span className="font-medium text-text">{signedInEmail ?? "your account"}</span>.
              Continue only if this is the email address your invitation was sent to.
            </p>
            {auth.state.status === "blocked" ? (
              <p className="text-sm leading-relaxed text-text-muted">
                Your account doesn&rsquo;t have active clinic access yet — accepting a valid
                invitation for this email will activate your membership.
              </p>
            ) : null}
            <Button
              type="button"
              variant="primary"
              className="h-11 w-full pointer-coarse:h-12"
              loading={busy}
              disabled={!ready}
              onClick={() => void handleAcceptInvitation()}
            >
              Accept invitation
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" className="h-10 w-full text-muted-foreground" onClick={() => void handleSwitchAccount()}>
              Use a different account
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2.5" role="tablist" aria-label="Account setup options">
              <Button
                type="button"
                variant={mode === "create" ? "secondary" : "outline"}
                className="h-11 w-full pointer-coarse:h-12"
                aria-pressed={mode === "create"}
                onClick={() => { setMode("create"); setFormError(null) }}
              >
                <UserRound data-icon="inline-start" aria-hidden="true" />
                Create account
              </Button>
              <Button
                type="button"
                variant={mode === "signin" ? "secondary" : "outline"}
                className="h-11 w-full pointer-coarse:h-12"
                aria-pressed={mode === "signin"}
                onClick={() => { setMode("signin"); setFormError(null) }}
              >
                <KeyRound data-icon="inline-start" aria-hidden="true" />
                I already have an account
              </Button>
            </div>

            <form onSubmit={mode === "create" ? handleCreateAccount : handleSignIn} noValidate>
              <FieldGroup className="gap-4">
                <Field>
                  <FieldLabel htmlFor="invite-email">Email</FieldLabel>
                  <Input
                    id="invite-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@clinic.example"
                    value={email}
                    disabled={busy}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <p className="text-xs text-text-muted">
                    Use the email address this invitation was sent to.
                  </p>
                </Field>
                <Field>
                  <FieldLabel htmlFor="invite-password">Password</FieldLabel>
                  <Input
                    id="invite-password"
                    type="password"
                    autoComplete={mode === "create" ? "new-password" : "current-password"}
                    value={password}
                    disabled={busy}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </Field>
                {mode === "create" ? (
                  <Field>
                    <FieldLabel htmlFor="invite-confirm">Confirm password</FieldLabel>
                    <Input
                      id="invite-confirm"
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      disabled={busy}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </Field>
                ) : null}
                <Button
                  type="submit"
                  variant="primary"
                  className="h-11 w-full pointer-coarse:h-12"
                  loading={busy}
                  disabled={!ready}
                >
                  {mode === "create" ? "Create account and continue" : "Sign in and continue"}
                </Button>
              </FieldGroup>
            </form>

            <div className="relative flex items-center py-1">
              <div className="grow border-t border-border" />
              <span className="mx-3 shrink text-xs text-text-muted">or</span>
              <div className="grow border-t border-border" />
            </div>
            <GoogleSignInButton
              label="Continue with Google"
              disabled={busy || !ready}
              loading={busy}
              onClick={() => void handleGoogle()}
            />
            <p className="text-center text-xs leading-relaxed text-text-muted">
              By continuing you create or connect the account for the invited
              email. Possession of this link alone does not grant access —
              your verified email must match the invitation.
            </p>
          </>
        )}

        {!isSupabaseConfigured ? (
          <p className="text-sm text-text-muted">Authentication is not configured in this environment.</p>
        ) : null}
      </div>
    </AuthShell>
  )
}
