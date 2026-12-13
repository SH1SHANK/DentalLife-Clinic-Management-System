import type { AuthChangeEvent, Session } from "@supabase/supabase-js"
import { mapAuthError } from "../model/errors.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"
export { authCallbackError } from "../../../infrastructure/supabase/client.ts"
import type { AuthActionError, ClinicAccessState } from "./types.ts"

export interface AuthAdapter {
  rpcClinicAccess: (accessToken?: string) => Promise<ClinicAccessState | null>
  completeAccountSetup: (profile: { fullName: string; phone?: string; designation?: string }) => Promise<void>
  signInWithPassword: (email: string, password: string) => Promise<AuthActionError | null>
  resetPasswordForEmail: (email: string, redirectTo: string) => Promise<AuthActionError | null>
  updateAuthUser: (attrs: {
    email?: string
    password?: string
    data?: Record<string, unknown>
  }) => Promise<AuthActionError | null>
  verifyOtp: (
    tokenHash: string,
    type: "invite" | "recovery" | "email"
  ) => Promise<{ email: string | null } | null>
  getSessionEmail: () => Promise<{ hasSession: boolean; email: string | null }>
  recordLoginActivity: (accessToken: string) => Promise<void>
  onAuthChange: (
    callback: (event: AuthChangeEvent, session: Session | null) => void
  ) => () => void
  signOut: () => Promise<void>
}


export const supabaseAuthAdapter: AuthAdapter = {
  async rpcClinicAccess(accessToken) {
    if (!supabase) throw new Error("Supabase is not configured.")
    const query = supabase.rpc("current_clinic_access")
    if (accessToken) query.setHeader("Authorization", `Bearer ${accessToken}`)
    const { data, error } = await query
    // Backend/RPC failures must NOT collapse into "no membership": throwing
    // preserves the distinction between authorization denied and
    // authorization unverifiable (Phase 11.8). Zero rows still means the
    // token had no identity attached.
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

  async completeAccountSetup(profile) {
    if (!supabase) throw new Error("Authentication is not configured.")
    const { error } = await supabase.rpc("complete_my_account_setup", {
      p_full_name: profile.fullName.trim(),
      p_phone: profile.phone?.trim() ?? "",
      p_designation: profile.designation?.trim() ?? "",
    })
    if (error) throw new Error(error.message)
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

  async verifyOtp(tokenHash, type) {
    if (!supabase) throw new Error("Authentication is not configured.")
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    })
    if (error || !data.session) return null
    return { email: data.session.user.email ?? null }
  },

  async getSessionEmail() {
    if (!supabase) throw new Error("Authentication is not configured.")
    const { data } = await supabase.auth.getSession()
    return {
      hasSession: Boolean(data.session),
      email: data.session?.user.email ?? null,
    }
  },

  async recordLoginActivity(accessToken) {
    await supabase?.rpc("record_login_activity").setHeader("Authorization", `Bearer ${accessToken}`)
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
    const { error } = await supabase.auth.signOut()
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
  const errDesc = hash.get("error_description") || search.get("error_description")
  if (errDesc || hash.get("error") || search.get("error")) {
    return {
      ok: false,
      message:
        errDesc ||
        "This invitation link is invalid or has expired. Ask the clinic administrator for a new invitation.",
    }
  }

  const tokenHash = search.get("token_hash")
  const type = search.get("type")
  if (tokenHash) {
    const verified = type === "invite" || type === "recovery" || type === "email"
      ? await adapter.verifyOtp(tokenHash, type)
      : null
    if (!verified) {
      return {
        ok: false,
        message:
          "This invitation link is invalid or has expired. Ask the clinic administrator for a new invitation.",
      }
    }
    return { ok: true, email: verified.email }
  }

  const session = await adapter.getSessionEmail()
  if (!session.hasSession) {
    return {
      ok: false,
      message: "A valid clinic invitation link is required to create an account.",
    }
  }
  return { ok: true, email: session.email }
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
  if (!session.hasSession || session.email !== params.invitedEmail) {
    return { ok: false, message: "Your invitation session has changed. Reopen your invitation link." }
  }

  const pwdErr = await adapter.updateAuthUser({
    password: params.password,
    data: { full_name: params.fullName.trim() },
  })
  if (pwdErr) {
    return { ok: false, message: pwdErr.message || "Could not set your password." }
  }

  try {
    await completeAccountSetup(
      {
        fullName: params.fullName,
        phone: params.phone,
        designation: params.designation,
      },
      adapter
    )
    return { ok: true }
  } catch {
    return {
      ok: false,
      message:
        "Your password was saved, but your clinic membership could not be verified. Contact the administrator.",
    }
  }
}

export async function resolveClinicAccess(
  { access_token, user }: Pick<Session, "access_token" | "user">,
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<ClinicAccessState> {
  const row = await adapter.rpcClinicAccess(access_token)
  if (row) return row
  // No rows: authenticated identity without a membership record. Backend
  // errors propagate from the adapter instead of reaching this fallback.
  return {
    clinic_id: null,
    role: null,
    member_status: null,
    full_name: null,
    email: user.email ?? null,
    phone: null,
    designation: null,
    avatar_url: null,
    access_request_status: "none",
  }
}

export async function completeAccountSetup(
  params: { fullName: string; phone?: string; designation?: string },
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<void> {
  await adapter.completeAccountSetup(params)
}

export async function recordLoginActivity(
  accessToken: string,
  adapter: AuthAdapter = supabaseAuthAdapter
): Promise<void> {
  await adapter.recordLoginActivity(accessToken)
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
  const target =
    redirectTo ??
    (typeof window !== "undefined"
      ? `${window.location.origin}/overview`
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
