import type { AuthChangeEvent, Session } from "@supabase/supabase-js"
import { mapAuthError } from "../model/errors.ts"
import { authCallbackError, supabase } from "../../../infrastructure/supabase/client.ts"
import { updateUserProfile } from "../../profile/index.ts"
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
  verifyOtp: (tokenHash: string) => Promise<{ email: string | null } | null>
  getSessionEmail: () => Promise<{ userId: string; email: string } | null>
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

  async verifyOtp(tokenHash) {
    if (!supabase) throw new Error("Authentication is not configured.")
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "invite",
    })
    if (error || !data.session) return null
    return { email: data.session.user.email ?? null }
  },

  async getSessionEmail() {
    if (!supabase) throw new Error("Authentication is not configured.")
    const { data: { user } } = await supabase.auth.getUser()
    if (!user?.invited_at || !user.email_confirmed_at || !user.email) return null
    return { userId: user.id, email: user.email }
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

export async function verifyInviteLink(
  searchStr: string,
  hashStr: string,
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<{ ok: true; email: string | null } | { ok: false; message: string }> {
  const search = new URLSearchParams(searchStr)
  const hash = new URLSearchParams(hashStr.replace(/^#/, ""))
  const invalid = {
    ok: false,
    message: "This invitation is invalid or has expired. Ask the administrator to invite the same email again.",
  } as const
  if (authCallbackError || hash.has("error_description") || search.has("error_description") ||
      hash.has("error") || search.has("error")) return invalid

  const tokenHash = search.get("token_hash")
  if (tokenHash) {
    if (search.get("type") !== "invite") return invalid
    const verified = await adapter.verifyOtp(tokenHash)
    return verified ? { ok: true, email: verified.email } : invalid
  }

  // With Supabase's standard email template the SDK has already exchanged
  // the link and removed the fragment by the time this page mounts.
  const session = await adapter.getSessionEmail()
  return session ? { ok: true, email: session.email } : invalid
}

export async function completeInvitedAccountSetup(
  params: {
    fullName: string
    phone?: string
    designation?: string
    password: string
    invitedEmail: string | null
  },
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
  const session = await adapter.getSessionEmail()
  if (!session || session.email !== params.invitedEmail) {
    return { ok: false, message: "Your invitation session has changed. Reopen your invitation link." }
  }

  try {
    await updateUserProfile(session.userId, params)
  } catch {
    return {
      ok: false,
      message: "Could not save your staff profile. Retry, or ask the administrator to finish approving your account.",
    }
  }
  // A different account may have signed in on another tab during the save.
  if ((await adapter.getSessionEmail())?.userId !== session.userId) {
    return { ok: false, message: "Your invitation session has changed. Reopen your invitation link." }
  }
  const error = await adapter.updateAuthUser({ password: params.password })
  if (error) return { ok: false, message: "Could not set your password. Try a different password or use Forgot password at sign in." }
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
    typeof window.PublicKeyCredential !== "undefined"
  )
}

export async function signInWithGoogle(
  redirectTo?: string,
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
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: target ? { redirectTo: target } : undefined,
  })
  if (error) {
    return { ok: false, message: mapAuthError(error.message, error.status) }
  }
  return { ok: true }
}

function mapPasskeyError(error: { message?: string; code?: string; name?: string }): string {
  const code = error.code ?? ""
  const msg = (error.message ?? "").toLowerCase()
  if (
    error.name === "NotAllowedError" ||
    error.name === "AbortError" ||
    msg.includes("not allowed") ||
    msg.includes("aborted") ||
    msg.includes("cancelled") ||
    msg.includes("canceled")
  ) {
    return "Passkey prompt was cancelled. Try again or sign in with your password."
  }
  if (code === "passkey_disabled") {
    return "Passkey sign-in is not enabled on the authentication server."
  }
  if (code === "webauthn_credential_not_found") {
    return "No matching passkey was found for this account."
  }
  if (code === "webauthn_credential_exists") {
    return "This device passkey is already registered to your account."
  }
  if (code === "too_many_passkeys") {
    return "You have reached the maximum number of passkeys for your account."
  }
  if (code === "webauthn_challenge_expired") {
    return "The passkey prompt timed out. Please try again."
  }
  return error.message || "Passkey authentication failed. Please try again."
}

export async function signInWithPasskey(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  if (!supabase) {
    return { ok: false, message: "Authentication is not configured." }
  }
  if (!isPasskeySupported()) {
    return {
      ok: false,
      message: "Passkeys are not supported in this browser.",
    }
  }
  const { error } = await supabase.auth.signInWithPasskey()
  if (error) {
    return { ok: false, message: mapPasskeyError(error) }
  }
  return { ok: true }
}

export async function listPasskeys(): Promise<PasskeyRecord[]> {
  if (!supabase) throw new Error("Authentication is not configured.")
  const { data, error } = await supabase.auth.passkey.list()
  if (error) throw new Error(mapPasskeyError(error))
  return (data ?? []) as PasskeyRecord[]
}

export async function registerPasskey(): Promise<
  { ok: true; passkey: PasskeyRecord } | { ok: false; message: string }
> {
  if (!supabase) {
    return { ok: false, message: "Authentication is not configured." }
  }
  if (!isPasskeySupported()) {
    return {
      ok: false,
      message: "Passkeys are not supported in this browser.",
    }
  }
  const { data, error } = await supabase.auth.registerPasskey()
  if (error || !data) {
    return {
      ok: false,
      message: error
        ? mapPasskeyError(error)
        : "Could not register passkey.",
    }
  }
  return { ok: true, passkey: data as PasskeyRecord }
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
