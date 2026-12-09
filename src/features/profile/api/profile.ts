import type { ClinicRole } from "../../../shared/lib/clinic-role.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"

const ALLOWED_AVATAR_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])
const MAX_AVATAR_BYTES = 2 * 1024 * 1024

export interface UserProfileRecord {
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

export interface ProfileAdapter {
  getCurrentUserId: () => Promise<string | null>
  fetchUserProfile: (userId: string) => Promise<UserProfileRecord | null>
  updateUserRow: (
    userId: string,
    fields: {
      full_name?: string
      phone?: string | null
      designation?: string | null
      avatar_url?: string | null
    }
  ) => Promise<void>
  createAvatarSignedUrl: (path: string, expiresInSeconds: number) => Promise<string | null>
  uploadAvatarObject: (path: string, file: File) => Promise<void>
  removeAvatarObjects: (paths: string[]) => Promise<void>
}

export const supabaseProfileAdapter: ProfileAdapter = {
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
    const { error } = await supabase.from("users").update(fields).eq("id", userId).select("id").single()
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

export async function loadUserProfile(
  adapter: ProfileAdapter = supabaseProfileAdapter
): Promise<{ profile: UserProfileRecord; avatarSignedUrl: string | null }> {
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
  adapter: ProfileAdapter = supabaseProfileAdapter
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
  adapter: ProfileAdapter = supabaseProfileAdapter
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
  adapter: ProfileAdapter = supabaseProfileAdapter
): Promise<void> {
  await adapter.updateUserRow(userId, { avatar_url: null })
  await adapter.removeAvatarObjects([currentAvatarUrl]).catch(() => undefined)
}
