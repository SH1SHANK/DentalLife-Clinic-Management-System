import { invokeFunction } from "@/infrastructure/supabase/functions"
import type { ClinicRole } from "../../../shared/lib/clinic-role.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"
import { DICEBEAR_AVATAR_PREFIX, isDicebearAvatarRef } from "../../../shared/ui/dicebear-assets/index.ts"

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
  fetchIdentityProviders: () => Promise<string[]>
  createAvatarSignedUrl: (path: string, expiresInSeconds: number) => Promise<string | null>
  uploadAvatarObject: (path: string, file: File) => Promise<void>
  confirmAvatarObject: (path: string, file: File) => Promise<void>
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
    const { data, error } = await supabase.from("staff").select("*").eq("id", userId).single()
    if (error) throw error
    return data as UserProfileRecord
  },

  async updateUserRow(userId, fields) {
    if (!supabase) throw new Error("Supabase is not configured.")
    const { error } = await supabase.from("staff").update(fields).eq("id", userId).select("id").single()
    if (error) throw error
  },

  async fetchIdentityProviders() {
    if (!supabase) return []
    const { data } = await supabase.auth.getUser()
    return (data.user?.identities ?? []).map((identity) => identity.provider)
  },
  async createAvatarSignedUrl(path) {
    const { url } = await invokeFunction<{ url: string }>("patient-files-r2", {body:{action:"avatar_read",path}})
    return url
  },
  async uploadAvatarObject(path, file) {
    const { url } = await invokeFunction<{ url:string }>("patient-files-r2", {body:{action:"avatar_upload",path,mimeType:file.type,size:file.size}})
    const result = await fetch(url,{method:"PUT",body:file,headers:{"Content-Type":file.type,"If-None-Match":"*"}})
    if (!result.ok) throw new Error("Photo upload failed.")
  },
  async confirmAvatarObject(path, file) {
    await invokeFunction("patient-files-r2", {body:{action:"avatar_confirm",path,mimeType:file.type,size:file.size}})
  },
  async removeAvatarObjects(paths) {
    for (const path of paths) await invokeFunction("patient-files-r2",{body:{action:"avatar_remove",path}})
  },

}

export async function loadUserProfile(
  adapter: ProfileAdapter = supabaseProfileAdapter
): Promise<{ profile: UserProfileRecord; avatarSignedUrl: string | null; identityProviders: string[] }> {
  const uid = await adapter.getCurrentUserId()
  if (!uid) throw new Error("Not signed in.")
  const profile = await adapter.fetchUserProfile(uid)
  if (!profile) throw new Error("Could not load your profile.")
  const avatarSignedUrl =
    profile.avatar_url && !isDicebearAvatarRef(profile.avatar_url)
      ? await adapter.createAvatarSignedUrl(profile.avatar_url, 3600)
      : null
  const identityProviders = await adapter.fetchIdentityProviders().catch(() => [] as string[])
  return { profile, avatarSignedUrl, identityProviders }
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
    await adapter.confirmAvatarObject(nextPath, file)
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
  // DiceBear refs are seeds, not storage objects — nothing to delete.
  if (!isDicebearAvatarRef(currentAvatarUrl)) {
    await adapter.removeAvatarObjects([currentAvatarUrl]).catch(() => undefined)
  }
}

/** Persist a DiceBear pool seed as the user's avatar (no SVG stored). */
export async function setDicebearAvatar(
  userId: string,
  seed: string,
  adapter: ProfileAdapter = supabaseProfileAdapter
): Promise<void> {
  await adapter.updateUserRow(userId, { avatar_url: `${DICEBEAR_AVATAR_PREFIX}${seed}` })
}
