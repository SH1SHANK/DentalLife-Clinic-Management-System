import { formatKolkataDateTime } from "../../../shared/lib/date.ts"
import type { AuthChangeEvent, Session } from "@supabase/supabase-js"
import { supabase } from "../../../infrastructure/supabase/client.ts"

export { formatKolkataDateTime }

export type ClinicRole = "super_admin" | "admin" | "staff"

export interface ClinicAccessState {
  clinic_id: string | null
  role: ClinicRole | null
  member_status: "active" | "deactivated" | null
  full_name: string | null
  email: string | null
  phone: string | null
  designation: string | null
  avatar_url: string | null
  access_request_status: "none" | "pending" | "approved" | "rejected" | null
}

export interface AccessRequestRecord {
  id: string
  full_name: string
  email: string
  designation: string | null
  status: "pending" | "approved" | "rejected"
  requested_at: string
  reviewed_at: string | null
  rejection_reason: string | null
}

export interface UserDirectoryRecord {
  id: string
  full_name: string
  email: string
  phone: string | null
  designation: string | null
  avatar_url: string | null
  role: ClinicRole
  status: "active" | "deactivated"
  created_at: string
  last_login_at: string | null
}

export type StaffMemberAction =
  | "deactivate"
  | "reactivate"
  | "promote_to_admin"
  | "demote_to_staff"

export interface GoogleCalendarConnection {
  connected: boolean
  status: "not_connected" | "connected" | "expired"
  account_email: string | null
  last_synced_at: string | null
  error: string | null
}

export interface AuthActionError {
  message: string
  status?: number
}

export interface ClinicAuthAdapter {
  rpcClinicAccess: () => Promise<ClinicAccessState | null>
  invokeFunction: <T>(
    name: string,
    options?: { method?: "GET" | "POST"; body?: Record<string, unknown> }
  ) => Promise<T>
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
  getCurrentUserId: () => Promise<string | null>
  fetchUserProfile: (userId: string) => Promise<UserDirectoryRecord | null>
  updateUserRow: (
    userId: string,
    fields: { full_name?: string; phone?: string | null; designation?: string | null; avatar_url?: string | null }
  ) => Promise<void>
  createAvatarSignedUrl: (path: string, expiresInSeconds: number) => Promise<string | null>
  uploadAvatarObject: (path: string, file: File) => Promise<void>
  removeAvatarObjects: (paths: string[]) => Promise<void>
}

export const supabaseClinicAuthAdapter: ClinicAuthAdapter = {
  async rpcClinicAccess() {
    if (!supabase) throw new Error("Supabase is not configured.")
    const { data, error } = await supabase.rpc("current_clinic_access")
    if (error || !Array.isArray(data) || data.length === 0) {
      return null
    }
    const access = data[0] as ClinicAccessState
    if (access.member_status === "active") {
      // Record login activity asynchronously without blocking access resolution
      void supabase.rpc("record_login_activity")
    }
    return access
  },

  async invokeFunction<T>(
    name: string,
    options?: { method?: "GET" | "POST"; body?: Record<string, unknown> }
  ): Promise<T> {
    if (!supabase) throw new Error("Supabase is not configured.")
    const { data, error } = await supabase.functions.invoke(name, options)
    if (error) throw error
    return data as T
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

  async getCurrentUserId() {
    if (!supabase) throw new Error("Supabase is not configured.")
    const { data } = await supabase.auth.getUser()
    return data.user?.id ?? null
  },

  async fetchUserProfile(userId) {
    if (!supabase) throw new Error("Supabase is not configured.")
    const [userRes, memberRes, authRes] = await Promise.all([
      supabase
        .from("users")
        .select("id, full_name, phone, designation, avatar_url, created_at, last_login_at")
        .eq("id", userId)
        .single(),
      supabase
        .from("clinic_members")
        .select("role, status")
        .eq("user_id", userId)
        .single(),
      supabase.auth.getUser(),
    ])
    if (userRes.error || !userRes.data || memberRes.error || !memberRes.data) {
      return null
    }
    return {
      ...userRes.data,
      email: authRes.data.user?.email ?? "",
      role: memberRes.data.role as ClinicRole,
      status: memberRes.data.status as "active" | "deactivated",
    }
  },

  async updateUserRow(userId, fields) {
    if (!supabase) throw new Error("Supabase is not configured.")
    const { error } = await supabase.from("users").update(fields).eq("id", userId)
    if (error) throw error
  },

  async createAvatarSignedUrl(path, expiresInSeconds) {
    if (!supabase) return null
    const { data } = await supabase.storage
      .from("user-avatars")
      .createSignedUrl(path, expiresInSeconds)
    return data?.signedUrl ?? null
  },

  async uploadAvatarObject(path, file) {
    if (!supabase) throw new Error("Supabase is not configured.")
    const { error } = await supabase.storage
      .from("user-avatars")
      .upload(path, file, { contentType: file.type, upsert: false })
    if (error) throw error
  },

  async removeAvatarObjects(paths) {
    if (!supabase || paths.length === 0) return
    await supabase.storage.from("user-avatars").remove(paths)
  },
}

const ALLOWED_AVATAR_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])
const MAX_AVATAR_BYTES = 2 * 1024 * 1024

export function mapAuthError(message: string, status?: number): string {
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

export function formatRoleLabel(role: ClinicRole): string {
  if (role === "super_admin") return "Super Admin"
  if (role === "admin") return "Admin"
  return "Staff"
}

export async function signInWithEmail(
  email: string,
  password: string,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
  const err = await adapter.signInWithPassword(email.trim(), password)
  if (err) {
    return { ok: false, message: mapAuthError(err.message, err.status) }
  }
  return { ok: true }
}

export async function requestPasswordReset(
  email: string,
  redirectTo: string,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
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
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
  const err = await adapter.updateAuthUser({ password })
  if (err) {
    return { ok: false, message: mapAuthError(err.message, err.status) }
  }
  return { ok: true }
}

export async function verifyInviteLink(
  searchStr: string,
  hashStr: string,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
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
  const type = search.get("type") as "invite" | "recovery" | "email" | null
  if (tokenHash && type) {
    const verified = await adapter.verifyOtp(tokenHash, type)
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
  params: { fullName: string; phone?: string; designation?: string; password: string },
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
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

export async function loadUserProfile(
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<{
  profile: UserDirectoryRecord
  avatarSignedUrl: string | null
}> {
  const uid = await adapter.getCurrentUserId()
  if (!uid) throw new Error("Not signed in.")
  const profile = await adapter.fetchUserProfile(uid)
  if (!profile) throw new Error("Could not load your profile.")
  const avatarSignedUrl = profile.avatar_url
    ? await adapter.createAvatarSignedUrl(profile.avatar_url, 3600)
    : null
  return { profile, avatarSignedUrl }
}

export async function updateUserProfile(
  userId: string,
  params: { fullName: string; phone?: string; designation?: string },
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<void> {
  await adapter.updateUserRow(userId, {
    full_name: params.fullName.trim(),
    phone: params.phone?.trim() || null,
    designation: params.designation?.trim() || null,
  })
}

export async function uploadUserAvatar(
  userId: string,
  previousAvatarUrl: string | null,
  file: File,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
    return { ok: false, message: "Please choose a JPEG, PNG, or WebP image." }
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return { ok: false, message: "Profile photo must be 2 MB or smaller." }
  }

  const ext =
    file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg"
  const nextPath = `${userId}/${crypto.randomUUID()}.${ext}`
  await adapter.uploadAvatarObject(nextPath, file)

  try {
    await adapter.updateUserRow(userId, { avatar_url: nextPath })
  } catch (err) {
    await adapter.removeAvatarObjects([nextPath]).catch(() => undefined)
    throw err
  }

  if (previousAvatarUrl) {
    await adapter.removeAvatarObjects([previousAvatarUrl]).catch(() => undefined)
  }
  return { ok: true }
}

export async function removeUserAvatar(
  userId: string,
  currentAvatarUrl: string,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<void> {
  await adapter.updateUserRow(userId, { avatar_url: null })
  await adapter.removeAvatarObjects([currentAvatarUrl]).catch(() => undefined)
}

export async function requestEmailChange(
  nextEmail: string,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<void> {
  const err = await adapter.updateAuthUser({ email: nextEmail.trim().toLowerCase() })
  if (err) throw new Error(err.message)
}

export async function changeUserPassword(
  email: string,
  currentPassword: string,
  newPassword: string,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<{ ok: true } | { ok: false; message: string }> {
  const reauthErr = await adapter.signInWithPassword(email, currentPassword)
  if (reauthErr) {
    return { ok: false, message: "Current password is incorrect." }
  }
  const updateErr = await adapter.updateAuthUser({ password: newPassword })
  if (updateErr) {
    return { ok: false, message: "Could not update password." }
  }
  return { ok: true }
}

export async function resolveClinicAccess(
  fallbackEmail: string | null,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<ClinicAccessState> {
  const row = await adapter.rpcClinicAccess()
  if (row) return row
  return {
    clinic_id: null,
    role: null,
    member_status: null,
    full_name: null,
    email: fallbackEmail,
    phone: null,
    designation: null,
    avatar_url: null,
    access_request_status: "none",
  }
}

export async function submitAccessRequest(
  params: { fullName: string; email: string; designation?: string },
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<string> {
  const data = await adapter.invokeFunction<{ message?: string } | null>(
    "submit-access-request",
    {
      body: {
        full_name: params.fullName.trim(),
        email: params.email.trim(),
        designation: params.designation?.trim() || undefined,
      },
    }
  )
  return (
    data?.message ||
    "Your access request has been submitted. The clinic administrator will review your request."
  )
}

export async function completeAccountSetup(
  params: { fullName: string; phone?: string; designation?: string },
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<void> {
  await adapter.invokeFunction("complete-account-setup", {
    body: {
      full_name: params.fullName.trim(),
      phone: params.phone?.trim() || undefined,
      designation: params.designation?.trim() || undefined,
    },
  })
}

export async function loadTeamDirectory(
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<{
  requests: AccessRequestRecord[]
  members: UserDirectoryRecord[]
}> {
  const [reqData, usersData] = await Promise.all([
    adapter.invokeFunction<{ requests?: AccessRequestRecord[] } | null>(
      "list-access-requests",
      { method: "GET" }
    ),
    adapter.invokeFunction<{ members?: UserDirectoryRecord[] } | null>(
      "manage-staff",
      { method: "GET" }
    ),
  ])
  return {
    requests: reqData?.requests ?? [],
    members: usersData?.members ?? [],
  }
}

export async function approveAccessRequest(
  requestId: string,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<void> {
  await adapter.invokeFunction("approve-access-request", {
    body: { request_id: requestId },
  })
}

export async function rejectAccessRequest(
  requestId: string,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<void> {
  await adapter.invokeFunction("reject-access-request", {
    body: { request_id: requestId },
  })
}

export async function manageStaffMember(
  action: StaffMemberAction,
  memberId: string,
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<void> {
  await adapter.invokeFunction("manage-staff", {
    body: { action, member_id: memberId },
  })
}

export async function createStaffMember(
  params: { fullName: string; email: string; designation?: string },
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<void> {
  await adapter.invokeFunction("manage-staff", {
    body: {
      action: "create_staff",
      full_name: params.fullName.trim(),
      email: params.email.trim().toLowerCase(),
      designation: params.designation?.trim() || undefined,
    },
  })
}

export async function getGoogleCalendarStatus(
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<GoogleCalendarConnection> {
  return adapter.invokeFunction<GoogleCalendarConnection>("google-calendar-status")
}

export async function startGoogleCalendarConnect(
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<string> {
  const data = await adapter.invokeFunction<{ authorization_url?: string } | null>(
    "google-calendar-connect",
    { body: {} }
  )
  if (!data?.authorization_url) {
    throw new Error("Could not start Google Calendar authorization.")
  }
  return data.authorization_url
}

export async function disconnectGoogleCalendar(
  adapter: ClinicAuthAdapter = supabaseClinicAuthAdapter
): Promise<void> {
  await adapter.invokeFunction("google-calendar-disconnect", { body: {} })
}

export type AuthSession = Session

export async function getAuthSession(): Promise<Session | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session
}

export function subscribeAuthState(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  if (!supabase) return () => {}
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange(callback)
  return () => subscription.unsubscribe()
}

export async function signOutAuth(): Promise<void> {
  if (!supabase) return
  await supabase.auth.signOut()
}
