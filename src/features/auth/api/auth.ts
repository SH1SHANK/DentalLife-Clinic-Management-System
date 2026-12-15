import type { AuthChangeEvent, Session } from "@supabase/supabase-js"
import { mapAuthError } from "../model/errors.ts"
import { authCallbackError, supabase } from "../../../infrastructure/supabase/client.ts"
import type { AuthActionError, ClinicAccessState } from "./types.ts"
import { getWorkspacePreferences } from "../../../shared/lib/preferences.ts"

export { authCallbackError }

export interface AuthAdapter {
  rpcClinicAccess: (accessToken?: string) => Promise<ClinicAccessState | null>
  signInWithPassword: (email: string, password: string) => Promise<AuthActionError | null>
  resetPasswordForEmail: (email: string, redirectTo: string) => Promise<AuthActionError | null>
  updateAuthUser: (attrs: {
    email?: string
    password?: string
  }) => Promise<AuthActionError | null>
  onAuthChange: (
    callback: (event: AuthChangeEvent, session: Session | null) => void
  ) => () => void
  signOut: () => Promise<void>
}


export const supabaseAuthAdapter: AuthAdapter = {
  async rpcClinicAccess(accessToken) {
    if (!supabase) throw new Error("Supabase is not configured.")
    const query = supabase.rpc("current_staff_access")
    if (accessToken) query.setHeader("Authorization", `Bearer ${accessToken}`)
    const { data, error } = await query
    // An unverifiable session is not the same as a denied one.
    if (error) {
      const numericCode = /^\d{3}$/.test(error.code ?? "") ? Number(error.code) : undefined
      throw Object.assign(new Error(error.message), {
        code: error.code,
        ...(numericCode ? { status: numericCode } : {}),
      })
    }
    if (!Array.isArray(data) || data.length === 0) {
      return null
    }
    return data[0] as ClinicAccessState
  },

  async signInWithPassword(email, password) {
    if (!supabase) throw new Error("Authentication is not configured.")
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return error ? { message: error.message, status: error.status } : null
  },

  async resetPasswordForEmail(email, redirectTo) {
    if (!supabase) throw new Error("Authentication is not configured.")
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
    return error ? { message: error.message, status: error.status } : null
  },

  async updateAuthUser(attrs) {
    if (!supabase) throw new Error("Authentication is not configured.")
    const { error } = await supabase.auth.updateUser(attrs)
    return error ? { message: error.message, status: error.status } : null
  },



  onAuthChange(callback) {
    if (!supabase) return () => {}
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(callback)
    return () => subscription.unsubscribe()
  },

  async signOut() {
    if (!supabase) return
    // Local scope: the everyday Sign Out ends only this device's session.
    // (Supabase JS defaults to global; every-scope actions are explicit.)
    const { error } = await supabase.auth.signOut({ scope: "local" })
    if (error) throw error
  },
}

export async function signInWithEmail(
  email: string,
  password: string,
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
  const err = await adapter.signInWithPassword(email.trim(), password)
  if (err) return { ok: false, message: mapAuthError(err.message, err.status) }
  return { ok: true }
}

export async function requestPasswordReset(
  email: string,
  redirectTo: string,
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const err = await adapter.resetPasswordForEmail(email.trim(), redirectTo)
  if (err && (err.status === 429 || err.message.toLowerCase().includes("rate"))) {
    return { ok: false, message: "Too many requests. Wait a moment and try again." }
  }
  if (err && (!err.status || err.status >= 500)) {
    return { ok: false, message: "Could not request a password reset. Check your connection and try again." }
  }
  return {
    ok: true,
    message: "If an account matches that email, a password reset link has been sent.",
  }
}

export async function updateUserPassword(
  password: string,
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
  const err = await adapter.updateAuthUser({ password })
  if (err) return { ok: false, message: mapAuthError(err.message, err.status) }
  return { ok: true }
}

export async function resolveClinicAccess(
  { access_token, user }: Pick<Session, "access_token" | "user">,
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<ClinicAccessState> {
  const row = await adapter.rpcClinicAccess(access_token)
  if (row) return row
  return {
    role: null,
    member_status: null,
    full_name: null,
    email: user.email ?? null,
    phone: null,
    designation: null,
    avatar_url: null,
    access_request_status: "none",
    haptics_enabled: null,
  }
}

export function subscribeAuthState(
  callback: (event: AuthChangeEvent, session: Session | null) => void,
  adapter: AuthAdapter = supabaseAuthAdapter
): () => void {
  return adapter.onAuthChange(callback)
}

export async function signOutAuth(
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<void> {
  await adapter.signOut()
}


export async function requestEmailChange(
  nextEmail: string,
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<void> {
  const err = await adapter.updateAuthUser({ email: nextEmail.trim().toLowerCase() })
  if (err) throw new Error(err.message)
}

export interface PasskeyRecord {
  id: string
  friendly_name?: string
  created_at: string
  last_used_at?: string
}

export function isPasskeySupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials?.create === "function" &&
    typeof navigator.credentials?.get === "function"
  )
}

export async function isConditionalMediationSupported(): Promise<boolean> {
  try {
    if (typeof window === "undefined") return false
    const pkc = window.PublicKeyCredential as unknown as
      | { isConditionalMediationAvailable?: () => Promise<unknown> }
      | undefined
    if (typeof pkc?.isConditionalMediationAvailable !== "function") return false
    return (await pkc.isConditionalMediationAvailable()) === true
  } catch {
    return false
  }
}

const GOOGLE_SIGN_IN_INTENT_KEY = "dentallife:auth:google-intent"
const GOOGLE_SIGN_IN_INTENT_TTL_MS = 10 * 60 * 1000

/**
 * Record (timestamp only, never tokens or user data) that a Google
 * redirect sign-in was started in this tab, so the post-redirect
 * landing can attribute the flow. Cleared on consume, sign-out and
 * blocked states; expires after 10 minutes regardless.
 */
export function markGoogleSignInIntent(): void {
  try {
    window.sessionStorage.setItem(
      GOOGLE_SIGN_IN_INTENT_KEY,
      JSON.stringify({ at: Date.now() }),
    )
  } catch {
    // Storage unavailable: intent tracking is best-effort only.
  }
}

export function clearGoogleSignInIntent(): void {
  try {
    window.sessionStorage.removeItem(GOOGLE_SIGN_IN_INTENT_KEY)
  } catch {
    // Best effort; a stale intent also expires by timestamp.
  }
}

/** Read-and-clear: true only for a fresh (<10min, non-future) intent. */
export function consumeGoogleSignInIntent(): boolean {
  let raw: string | null = null
  try {
    raw = window.sessionStorage.getItem(GOOGLE_SIGN_IN_INTENT_KEY)
  } catch {
    return false
  }
  if (raw === null) return false
  clearGoogleSignInIntent()
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return false
    const at = (parsed as { at?: unknown }).at
    if (typeof at !== "number" || !Number.isFinite(at)) return false
    const now = Date.now()
    return at <= now && now - at < GOOGLE_SIGN_IN_INTENT_TTL_MS
  } catch {
    return false
  }
}

export async function signInWithGoogle(
  redirectTo?: string,
  oauthOptions?: { prompt?: string; loginHint?: string },
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!supabase) {
    return { ok: false, message: "Authentication is not configured." }
  }
  const landing = getWorkspacePreferences().landingPage
  const landingPath =
    landing === "patients" ? "/patients" : landing === "calendar" ? "/calendar" : "/overview"
  const target =
    redirectTo ??
    (typeof window !== "undefined"
      ? `${window.location.origin}${landingPath}`
      : undefined)
  const queryParams: Record<string, string> = {}
  if (oauthOptions?.prompt) queryParams.prompt = oauthOptions.prompt
  if (oauthOptions?.loginHint) queryParams.login_hint = oauthOptions.loginHint
  markGoogleSignInIntent()
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      ...(target ? { redirectTo: target } : {}),
      ...(Object.keys(queryParams).length > 0 ? { queryParams } : {}),
    },
  })
  if (error) {
    // A failed/abandoned attempt must not leave a stale intent
    // that a later password/passkey sign-in could consume.
    clearGoogleSignInIntent()
    return { ok: false, message: mapAuthError(error.message, error.status) }
  }
  return { ok: true }
}

export type PasskeyErrorKind =
  | "cancelled"
  | "unsupported"
  | "already_exists"
  | "too_many"
  | "expired"
  | "disabled"
  | "not_found"
  | "unknown"

interface PasskeyErrorLike {
  message?: string
  code?: string
  name?: string
}

/**
 * Classify any passkey failure (Supabase AuthError, DOMException, or
 * plain object) into a stable kind. Unknown shapes fall through to
 * "unknown" — never leak raw server text to the user.
 */
export function classifyPasskeyError(error: unknown): PasskeyErrorKind {
  const like = (error ?? {}) as PasskeyErrorLike
  const code = typeof like.code === "string" ? like.code.toLowerCase() : ""
  const name = typeof like.name === "string" ? like.name : ""
  const msg = typeof like.message === "string" ? like.message.toLowerCase() : ""
  if (code === "passkey_disabled") return "disabled"
  if (code === "webauthn_credential_exists") return "already_exists"
  if (code === "too_many_passkeys") return "too_many"
  if (code === "webauthn_challenge_expired") return "expired"
  if (code === "webauthn_credential_not_found") return "not_found"
  if (
    name === "NotAllowedError" ||
    name === "AbortError" ||
    msg.includes("error_ceremony_aborted") ||
    msg.includes("cancel") ||
    msg.includes("aborted") ||
    msg.includes("not allowed")
  ) {
    return "cancelled"
  }
  if (
    name === "NotSupportedError" ||
    msg.includes("not supported") ||
    msg.includes("unsupported") ||
    (msg.includes("publickeycredential") &&
      (msg.includes("not available") ||
        msg.includes("unavailable") ||
        msg.includes("missing") ||
        msg.includes("undefined") ||
        msg.includes("is not defined") ||
        msg.includes("not defined")))
  ) {
    return "unsupported"
  }
  return "unknown"
}

function mapPasskeyError(error: PasskeyErrorLike): string {
  switch (classifyPasskeyError(error)) {
    case "cancelled":
      return "Passkey prompt was cancelled. Try again or sign in with your password."
    case "disabled":
      return "Passkey sign-in is not enabled on the authentication server."
    case "already_exists":
      return "This device passkey is already registered to your account."
    case "too_many":
      return "You have reached the maximum number of passkeys for your account."
    case "expired":
      return "The passkey prompt timed out. Please try again."
    case "not_found":
      return "No matching passkey was found for this account."
    case "unsupported":
      return "Passkeys are not supported in this browser."
    default:
      return "Passkey authentication failed. Please try again."
  }
}

export async function signInWithPasskey(
  options?: {
    mediation?: "conditional" | "optional" | "required"
    signal?: AbortSignal
  },
): Promise<
  { ok: true } | { ok: false; message: string; errorKind?: PasskeyErrorKind }
> {
  if (!supabase) {
    return { ok: false, message: "Authentication is not configured." }
  }
  if (!isPasskeySupported()) {
    return {
      ok: false,
      message: "Passkeys are not supported in this browser.",
      errorKind: "unsupported",
    }
  }
  try {
    const { error } = options
      ? await supabase.auth.signInWithPasskey({ options })
      : await supabase.auth.signInWithPasskey()
    if (error) {
      return {
        ok: false,
        message: mapPasskeyError(error),
        errorKind: classifyPasskeyError(error),
      }
    }
    return { ok: true }
  } catch (caught) {
    return {
      ok: false,
      message: mapPasskeyError(caught as PasskeyErrorLike),
      errorKind: classifyPasskeyError(caught),
    }
  }
}

export async function listPasskeys(): Promise<PasskeyRecord[]> {
  if (!supabase) throw new Error("Authentication is not configured.")
  const { data, error } = await supabase.auth.passkey.list()
  if (error) throw new Error(mapPasskeyError(error))
  return (data ?? []) as PasskeyRecord[]
}

export async function registerPasskey(
  options?: { signal?: AbortSignal },
): Promise<
  | { ok: true; passkey: PasskeyRecord }
  | { ok: false; message: string; errorKind?: PasskeyErrorKind }
> {
  if (!supabase) {
    return { ok: false, message: "Authentication is not configured." }
  }
  if (!isPasskeySupported()) {
    return {
      ok: false,
      message: "Passkeys are not supported in this browser.",
      errorKind: "unsupported",
    }
  }
  try {
    const { data, error } = options?.signal
      ? await supabase.auth.registerPasskey({ options: { signal: options.signal } })
      : await supabase.auth.registerPasskey()
    if (error || !data) {
      return {
        ok: false,
        message: error ? mapPasskeyError(error) : "Could not register passkey.",
        errorKind: error ? classifyPasskeyError(error) : "unknown",
      }
    }
    return { ok: true, passkey: data as PasskeyRecord }
  } catch (caught) {
    return {
      ok: false,
      message: mapPasskeyError(caught as PasskeyErrorLike),
      errorKind: classifyPasskeyError(caught),
    }
  }
}

export async function renamePasskey(
  passkeyId: string,
  friendlyName: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!supabase) {
    return { ok: false, message: "Authentication is not configured." }
  }
  const trimmed = friendlyName.trim()
  if (!trimmed) {
    return { ok: false, message: "Enter a name for this passkey." }
  }
  const { error } = await supabase.auth.passkey.update({
    passkeyId,
    friendlyName: trimmed.slice(0, 120),
  })
  if (error) {
    return { ok: false, message: mapPasskeyError(error) }
  }
  return { ok: true }
}

export async function deletePasskey(
  passkeyId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!supabase) {
    return { ok: false, message: "Authentication is not configured." }
  }
  const { error } = await supabase.auth.passkey.delete({ passkeyId })
  if (error) {
    return { ok: false, message: mapPasskeyError(error) }
  }
  return { ok: true }
}

export async function changeUserPassword(
  email: string,
  currentPassword: string,
  newPassword: string,
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
  const reauthErr = await adapter.signInWithPassword(email, currentPassword)
  if (reauthErr) return { ok: false, message: "Current password is incorrect." }
  const updateErr = await adapter.updateAuthUser({ password: newPassword })
  if (updateErr) return { ok: false, message: mapAuthError(updateErr.message, updateErr.status) }
  return { ok: true }
}

/**
 * Revoke every other session (other devices/browsers) while keeping the
 * current session signed in. Supabase JS signOut defaults to global scope,
 * so the ordinary sign-out already ends all sessions; this is the distinct
 * "keep this device, end the rest" action surfaced from Profile.
 */
export async function signOutOtherDevices(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  if (!supabase) {
    return { ok: false, message: "Authentication is not configured." }
  }
  const { error } = await supabase.auth.signOut({ scope: "others" })
  if (error) {
    return { ok: false, message: mapAuthError(error.message, error.status) }
  }
  return { ok: true }
}

/**
 * End every session for this account, including the current one.
 * Revocation applies to refresh tokens server-side; access tokens already
 * issued may remain valid until they expire.
 */
export async function signOutEverywhere(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  if (!supabase) {
    return { ok: false, message: "Authentication is not configured." }
  }
  const { error } = await supabase.auth.signOut({ scope: "global" })
  if (error) {
    return { ok: false, message: mapAuthError(error.message, error.status) }
  }
  return { ok: true }
}
