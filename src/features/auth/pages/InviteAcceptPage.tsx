import * as React from "react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  KeyRound,
  Lock,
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
import { PasswordStrengthMeter } from "../components/PasswordStrength"
import { AuthSuccessMark } from "../components/AuthSuccessMark"
import { useSpringValue } from "@/shared/lib/spring"
import { GoogleSignInButton } from "../components/GoogleSignInButton"
import { AuthDiscoveryMessage } from "@/shared/ui/composites/contextual-tip"
import { markOnboardingJustAccepted } from "@/features/onboarding"
import { reportRouteView } from "@/shared/lib/telemetry-emit"
import { preloadPasswordStrength } from "@/shared/lib/password-strength"

const TOKEN_STORAGE_KEY = "dentallife:invite-token"
const TOKEN_PERSIST_KEY = "dentallife:invite-token:persist"

/**
 * The invite token must survive two round-trips that tab-scoped
 * sessionStorage does not reliably survive: OAuth redirects away and
 * back, and email-confirmation links opened in a new tab. It is kept in
 * sessionStorage (primary) mirrored to localStorage (fallback), and
 * cleared from BOTH on acceptance, terminal preview states, and account
 * switch. The mirror shares the exposure class of the Supabase session
 * itself (also localStorage) and the token alone still grants nothing —
 * acceptance requires the verified, email-matched account.
 */
function storeInviteToken(value: string): void {
  try {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, value)
  } catch {
    // storage unavailable — in-memory copy still works for this mount
  }
  try {
    window.localStorage.setItem(TOKEN_PERSIST_KEY, value)
  } catch {
    // storage unavailable — session copy above still works same-tab
  }
}

function clearInviteToken(): void {
  try {
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // ignore
  }
  try {
    window.localStorage.removeItem(TOKEN_PERSIST_KEY)
  } catch {
    // ignore
  }
}

type Preview =
  | { status: "loading" }
  | { status: "error" }
  | { status: "invalid" | "expired" | "revoked" | "accepted" }
  | {
      status: "ready"
      email: string
      recipientName: string
      role: string
      expiresAt: string
      clinicName: string
      inviterName: string | null
      message: string | null
    }

async function fetchPreview(token: string): Promise<Preview> {
  const result = await validateInvitation(token)
  if (result.reason === "ok") {
    return {
      status: "ready",
      email: result.email,
      recipientName: result.recipientName,
      role: result.role,
      expiresAt: result.expiresAt,
      clinicName: result.clinicName,
      inviterName: result.inviterName,
      message: result.message,
    }
  }
  return { status: result.reason }
}

function readInitialToken(search: string): string | null {
  const fromUrl = new URLSearchParams(search).get("token")
  if (fromUrl) return fromUrl
  try {
    const sessionToken = window.sessionStorage.getItem(TOKEN_STORAGE_KEY)
    if (sessionToken) return sessionToken
  } catch {
    // fall through to the persistent mirror
  }
  try {
    return window.localStorage.getItem(TOKEN_PERSIST_KEY)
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
 * Create-account / existing-account switch with a dual-edge spring pill
 * (D3 lead/trail pattern): the leading edge travels with the fast preset,
 * the trailing edge lags, so the pill stretches organically mid-flight.
 */
function ModeSwitch({ mode, onModeChange }: { mode: "create" | "signin"; onModeChange: (mode: "create" | "signin") => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const createRef = useRef<HTMLButtonElement>(null)
  const signinRef = useRef<HTMLButtonElement>(null)
  const [edgeStart, setEdgeStart] = useSpringValue(0, "trail")
  const [edgeEnd, setEdgeEnd] = useSpringValue(0, "lead")
  const [buttonWidth, setButtonWidth] = React.useState(0)
  const lastTarget = useRef<{ start: number; end: number } | null>(null)

  const measure = useCallback(() => {
    const container = containerRef.current
    const active = mode === "create" ? createRef.current : signinRef.current
    if (!container || !active) return
    const c = container.getBoundingClientRect()
    const b = active.getBoundingClientRect()
    if (b.width === 0) return
    const start = b.left - c.left
    const end = start + b.width
    setButtonWidth(b.width)
    const prev = lastTarget.current
    const forward = prev ? end >= prev.end : true
    lastTarget.current = { start, end }
    setEdgeStart(start, forward ? "trail" : "lead")
    setEdgeEnd(end, forward ? "lead" : "trail")
  }, [mode, setEdgeStart, setEdgeEnd])

  useLayoutEffect(() => {
    measure()
  }, [measure])

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(measure)
    ro.observe(container)
    return () => ro.disconnect()
  }, [measure])

  const scaleX = buttonWidth > 0 ? (edgeEnd - edgeStart) / buttonWidth : 1

  return (
    <div
      ref={containerRef}
      className="relative flex rounded-full bg-surface-low p-1 ring-1 ring-border"
      role="tablist"
      aria-label="Account setup options"
    >
      <span
        aria-hidden="true"
        className="absolute top-1 bottom-1 left-0 rounded-full bg-surface shadow-elev-1 ring-1 ring-border"
        style={{
          width: buttonWidth || undefined,
          transform: `translateX(${edgeStart}px) scaleX(${scaleX})`,
          transformOrigin: "left center",
        }}
      />
      <button
        ref={createRef}
        type="button"
        role="tab"
        aria-selected={mode === "create"}
        className={`relative z-10 flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-12 ${
          mode === "create" ? "font-semibold text-text" : "font-medium text-text-muted"
        }`}
        onClick={() => onModeChange("create")}
      >
        <UserRound data-icon="inline-start" aria-hidden="true" className="size-4" />
        Create account
      </button>
      <button
        ref={signinRef}
        type="button"
        role="tab"
        aria-selected={mode === "signin"}
        className={`relative z-10 flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-12 ${
          mode === "signin" ? "font-semibold text-text" : "font-medium text-text-muted"
        }`}
        onClick={() => onModeChange("signin")}
      >
        <KeyRound data-icon="inline-start" aria-hidden="true" className="size-4" />
        Existing account
      </button>
    </div>
  )
}

/**
 * Invitation landing + onboarding (Pass II overhaul).
 *
 * The token is read once, immediately scrubbed from the address bar, and
 * kept in browser storage (see storeInviteToken) so the Google/email
 * confirmation round-trips can recover it. Opening the link never consumes the
 * invitation; consumption happens only in accept_clinic_invitation after
 * verified identity, inside one database transaction.
 */
export function InviteAcceptPage() {
  React.useEffect(() => {
    reportRouteView()
  }, [])
  const navigate = useNavigate()
  const location = useLocation()
  const auth = useAuth()
  const [token, setToken] = useState<string | null>(() => {
    const value = readInitialToken(location.search)
    return value && /^[0-9a-f]{64}$/.test(value) ? value : null
  })
  const [pastedLink, setPastedLink] = useState("")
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

  // Scrub the token from the address bar and persist it for the OAuth /
  // email-confirmation round-trips (mount-once side effect).
  useEffect(() => {
    if (!token) return
    storeInviteToken(token)
    const params = new URLSearchParams(window.location.search)
    if (params.has("token")) {
      params.delete("token")
      const qs = params.toString()
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Warm the lazy zxcvbn dictionaries while the invitee orients.
  useEffect(() => {
    preloadPasswordStrength()
  }, [])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchPreview(token)
      .then((result) => {
        if (!cancelled) setPreview(result)
      })
      .catch(() => {
        if (!cancelled) setPreview({ status: "error" })
      })
    return () => {
      cancelled = true
    }
  }, [token])

  // Terminal states never need the stored token again.
  useEffect(() => {
    if (preview.status === "invalid" || preview.status === "expired" || preview.status === "revoked" || preview.status === "accepted") {
      clearInviteToken()
    }
  }, [preview.status])

  const retryValidate = useCallback(() => {
    if (!token) return
    setPreview({ status: "loading" })
    void fetchPreview(token)
      .then(setPreview)
      .catch(() => setPreview({ status: "error" }))
  }, [token])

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
      clearInviteToken()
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
        retryValidate()
      } else {
        setFormError("We couldn't complete activation. Check your connection and try again.")
      }
    } finally {
      setBusy(false)
    }
  }

  // The invitation is bound to one email: once the preview loads, that
  // address is shown locked in the form (membership can only activate for
  // it), so invitees never retype or mistype it.
  // Empty string (older RPC during a rolling deploy) must not lock the
  // field empty — only a real bound address locks it.
  const invitedEmail = preview.status === "ready" && preview.email ? preview.email : null
  const effectiveEmail = invitedEmail ?? email

  async function handleCreateAccount(event: React.FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!isSupabaseConfigured) {
      setFormError("Authentication is not configured.")
      return
    }
    const trimmedEmail = effectiveEmail.trim().toLowerCase()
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
      const { hasSession, alreadyRegistered } = await signUpForInvitation(trimmedEmail, password)
      if (alreadyRegistered && !hasSession) {
        // Duplicate signup is obfuscated by Supabase (no confirmation mail
        // is sent); route the invitee to sign-in instead of a dead end.
        setMode("signin")
        setPassword("")
        setConfirmPassword("")
        setFormError("An account with this email already exists. Sign in with it below to accept your invitation.")
      } else if (!hasSession) {
        setConfirmEmailSent(true)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : ""
      if (/already registered|already exists/i.test(message)) {
        setMode("signin")
        setPassword("")
        setConfirmPassword("")
        setFormError("An account with this email already exists. Sign in with it below to accept your invitation.")
      } else {
        setFormError(message || "Could not create your account. Try again.")
      }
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
    const result = await signInWithEmail(effectiveEmail.trim().toLowerCase(), password)
    setBusy(false)
    if (!result.ok) {
      setFormError(result.message)
    }
  }

  async function handleGoogle() {
    setFormError(null)
    setBusy(true)
    // No token in the OAuth redirect: it is restored from browser
    // storage on return, keeping bearer tokens out of provider
    // authorize URLs and browser history.
    const target = `${window.location.origin}/invite/accept`
    const result = await signInWithGoogle(target, { prompt: "select_account" })
    setBusy(false)
    if (!result.ok) setFormError(result.message)
  }

  async function handleSwitchAccount() {
    clearInviteToken()
    await auth.signOut().catch(() => undefined)
    setMode("signin")
    setPassword("")
    setConfirmPassword("")
  }

  // ---- terminal states -------------------------------------------------
  if (acceptedRole) {
    return (
      <AuthShell title="Welcome aboard" subtitle={`Your ${roleLabel(acceptedRole).toLowerCase()} membership is active.`}>
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-surface-low/60 px-4 py-4">
            <div className="flex items-center gap-3">
              <AuthSuccessMark />
              <p className="text-sm font-semibold text-text">Membership activated</p>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-text-muted">
              You can now enter the clinic workspace. You may optionally add a
              passkey later in Profile → Security &amp; Devices.
            </p>
          </div>
          <Button type="button" variant="primary" className="h-11 w-full pointer-coarse:h-12" onClick={() => { markOnboardingJustAccepted(auth.userId); navigate("/today", { replace: true }) }}>
            Enter workspace
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" className="h-10 w-full text-muted-foreground" onClick={() => { markOnboardingJustAccepted(auth.userId); navigate("/profile?tab=security", { replace: true }) }}>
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
          <AuthFeedback formError={formError} infoMessage={null} />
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
          {preview.status !== "accepted" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const pasted = pastedLink.trim()
                const fromUrl = (() => {
                  try {
                    return new URL(pasted).searchParams.get("token")
                  } catch {
                    return null
                  }
                })()
                const candidate = fromUrl ?? pasted
                if (!/^[0-9a-f]{64}$/.test(candidate)) {
                  setFormError("Paste the full invitation link from your administrator.")
                  return
                }
                storeInviteToken(candidate)
                setFormError(null)
                setToken(candidate)
              }}
              className="space-y-2"
            >
              <Field>
                <FieldLabel htmlFor="invite-paste">Have a newer invitation link?</FieldLabel>
                <Input
                  id="invite-paste"
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  placeholder="Paste the invitation link"
                  value={pastedLink}
                  onChange={(e) => setPastedLink(e.target.value)}
                />
              </Field>
              <Button type="submit" variant="secondary" className="h-10 w-full pointer-coarse:h-11">
                Continue with this link
              </Button>
            </form>
          ) : null}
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
            onClick={retryValidate}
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
      title={ready ? "You're invited to DentalLife" : "Accept invitation"}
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
              We sent a confirmation link to <span className="font-medium text-text">{effectiveEmail.trim().toLowerCase()}</span>.
              Open it, then return here to finish accepting your invitation. Keep this tab
              open — if confirmation opens a new tab, reopen your invitation link there to continue.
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
            <ModeSwitch mode={mode} onModeChange={(next) => { setMode(next); setFormError(null); setPassword(""); setConfirmPassword("") }} />

            <form onSubmit={mode === "create" ? handleCreateAccount : handleSignIn} noValidate>
              <FieldGroup className="gap-4">
                <Field>
                  <FieldLabel htmlFor="invite-email">
                    Email
                    {invitedEmail ? <Lock data-icon="inline-start" aria-hidden="true" /> : null}
                  </FieldLabel>
                  <Input
                    id="invite-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@clinic.example"
                    value={effectiveEmail}
                    disabled={busy}
                    readOnly={invitedEmail !== null}
                    aria-readonly={invitedEmail !== null || undefined}
                    aria-describedby="invite-email-hint"
                    className={invitedEmail ? "read-only:bg-surface-low read-only:text-text-muted" : undefined}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <p id="invite-email-hint" className="text-xs text-text-muted">
                    {invitedEmail
                      ? "This invitation was sent to this email — membership activates for this address only, so it can't be changed."
                      : "Use the email address this invitation was sent to."}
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
                  <PasswordStrengthMeter
                    password={password}
                    userInputs={[effectiveEmail, preview.status === "ready" ? preview.recipientName : ""]}
                    requirements={[
                      { id: "length", label: "At least 8 characters", satisfied: password.length >= 8, enforced: true },
                      { id: "match", label: "Passwords match", satisfied: password.length > 0 && password === confirmPassword, enforced: true },
                    ]}
                  />
                ) : null}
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
            <div className="mt-2 border-t border-border pt-4">
              <AuthDiscoveryMessage />
            </div>
          </>
        )}

        {!isSupabaseConfigured ? (
          <p className="text-sm text-text-muted">Authentication is not configured in this environment.</p>
        ) : null}
      </div>
    </AuthShell>
  )
}
